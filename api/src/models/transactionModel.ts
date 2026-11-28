import { RowDataPacket, ResultSetHeader, pool } from '../config/database';

export interface TxnHeader {
  wth_refno: number;
  wth_stncode: string | null;
  wth_docno: string;
  wth_date: string;
  wth_cuscode: string | null;
  wth_type: 'WI' | 'PU' | 'DL';
  wth_totalamt: number;
  wth_balanceamt: number;
  wth_balancestatus: 'PD' | 'UP';
  wth_payoption: string | null;
  wth_status: string;
  wth_datecreated: string;
  wth_userid: string | null;
  customer_name: string | null;
}

export interface TxnDetail {
  wtd_refno: number;
  wtd_stncode: string | null;
  wtd_docno: string;
  wtd_seqno: number;
  wtd_itemcode: string;
  wtd_qty: number;
  wtd_uprice: number;
  wtd_amount: number;
  wr_desc: string | null;
}

export type TxnType = 'WI' | 'PU' | 'DL';
export type PayOption = 'CS' | 'QR' | 'GC' | 'CR';
export type WthStatus = 'C' | 'P' | 'D';
export type BalanceStatus = 'PD' | 'UP';

export interface CloseLineUpdate {
  seqno: number;
  qtypickup: number | null;
}

export type CloseResult =
  | { ok: true; affected: number; nextStatus: 'C' | 'D' }
  | { ok: false; reason: 'not_found' | 'already_closed' | 'invalid_type' };

export type CollectResult =
  | { ok: true; balanceamt: number; balancestatus: BalanceStatus }
  | { ok: false; reason: 'not_found' | 'already_paid' | 'overpay'; currentBalance?: number };

const TXN_HEADER_SELECT = `
  SELECT h.wth_refno, h.wth_stncode, h.wth_docno, h.wth_date, h.wth_cuscode,
         h.wth_type, h.wth_totalamt, h.wth_balanceamt, h.wth_balancestatus, h.wth_payoption, h.wth_status,
         h.wth_datecreated, h.wth_userid,
         c.cus_name AS customer_name
    FROM water_tranheader h
    LEFT JOIN CustomerInfo c ON c.cus_code = h.wth_cuscode
`;

/**
 * List transactions whose creation date falls within [from, to] (inclusive).
 * Both dates are expected as 'YYYY-MM-DD'. Defaults to today for both if callers
 * want a single-day view. Branch filter applied when branchId is set.
 */
export const listTransactions = async (
  branchId: string | null,
  from: string,
  to: string
): Promise<TxnHeader[]> => {
  if (branchId) {
    const [rows] = await pool.query<RowDataPacket>(
      `${TXN_HEADER_SELECT}
         WHERE h.wth_stncode = ?
           AND CAST(h.wth_datecreated AS DATE) BETWEEN ? AND ?
         ORDER BY h.wth_datecreated DESC`,
      [branchId, from, to]
    );
    return rows as TxnHeader[];
  }
  const [rows] = await pool.query<RowDataPacket>(
    `${TXN_HEADER_SELECT}
       WHERE CAST(h.wth_datecreated AS DATE) BETWEEN ? AND ?
       ORDER BY h.wth_datecreated DESC`,
    [from, to]
  );
  return rows as TxnHeader[];
};

export const findTransactionByDocno = async (
  docno: string
): Promise<TxnHeader | null> => {
  const [rows] = await pool.query<RowDataPacket>(
    `SELECT TOP 1 h.wth_refno, h.wth_stncode, h.wth_docno, h.wth_date, h.wth_cuscode,
            h.wth_type, h.wth_totalamt, h.wth_balanceamt, h.wth_balancestatus, h.wth_payoption, h.wth_status,
            h.wth_datecreated, h.wth_userid,
            c.cus_name AS customer_name
       FROM water_tranheader h
       LEFT JOIN CustomerInfo c ON c.cus_code = h.wth_cuscode
       WHERE h.wth_docno = ?`,
    [docno]
  );
  return (rows[0] as TxnHeader) ?? null;
};

export const listTransactionDetails = async (
  docno: string
): Promise<TxnDetail[]> => {
  const [rows] = await pool.query<RowDataPacket>(
    `SELECT d.wtd_refno, d.wtd_stncode, d.wtd_docno, d.wtd_seqno, d.wtd_itemcode,
            d.wtd_qty, d.wtd_uprice, d.wtd_amount,
            p.wr_desc
       FROM water_trandetails d
       LEFT JOIN pdtitem_water p ON p.wr_code = d.wtd_itemcode
       WHERE d.wtd_docno = ?
       ORDER BY d.wtd_seqno ASC`,
    [docno]
  );
  return rows as TxnDetail[];
};

/**
 * Closes a pending pickup or delivery transaction. For PU → status 'C',
 * for DL → status 'D'. Line qtypickup updates are applied in the same
 * transaction. Used from a single /close endpoint — the server decides
 * the terminal status from wth_type so the client doesn't need to know.
 */
export const closeTransaction = async (
  docno: string,
  lineUpdates: CloseLineUpdate[]
): Promise<CloseResult> => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<RowDataPacket>(
      `SELECT wth_type, wth_status
         FROM water_tranheader WITH (UPDLOCK, HOLDLOCK)
        WHERE wth_docno = ?`,
      [docno]
    );
    const row = rows[0] as { wth_type: TxnType; wth_status: WthStatus } | undefined;
    if (!row) {
      await conn.rollback();
      return { ok: false, reason: 'not_found' };
    }
    if (row.wth_type !== 'PU' && row.wth_type !== 'DL') {
      await conn.rollback();
      return { ok: false, reason: 'invalid_type' };
    }
    if (row.wth_status !== 'P') {
      await conn.rollback();
      return { ok: false, reason: 'already_closed' };
    }
    const nextStatus: 'C' | 'D' = row.wth_type === 'PU' ? 'C' : 'D';
    const [headerRes] = await conn.query<ResultSetHeader>(
      `UPDATE water_tranheader
         SET wth_status = ?
       WHERE wth_docno = ? AND wth_status = 'P'`,
      [nextStatus, docno]
    );
    const affected = headerRes.affectedRows ?? 0;
    if (affected === 0) {
      await conn.rollback();
      return { ok: false, reason: 'already_closed' };
    }
    for (const u of lineUpdates) {
      if (u.qtypickup === null) continue;
      await conn.query<ResultSetHeader>(
        `UPDATE water_trandetails
           SET wtd_qtypickup = ?
         WHERE wtd_docno = ? AND wtd_seqno = ?`,
        [u.qtypickup, docno, u.seqno]
      );
    }
    await conn.commit();
    return { ok: true, affected, nextStatus };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

export const collectPayment = async (
  docno: string,
  amount: number,
  payoption: PayOption | null = null
): Promise<CollectResult> => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    const [rows] = await conn.query<RowDataPacket>(
      `SELECT wth_balanceamt, wth_balancestatus
         FROM water_tranheader WITH (UPDLOCK, HOLDLOCK)
        WHERE wth_docno = ?`,
      [docno]
    );
    const row = rows[0] as
      | { wth_balanceamt: number; wth_balancestatus: BalanceStatus }
      | undefined;
    if (!row) {
      await conn.rollback();
      return { ok: false, reason: 'not_found' };
    }
    const current = Number(row.wth_balanceamt) || 0;
    if (row.wth_balancestatus !== 'UP' || current <= 0) {
      await conn.rollback();
      return { ok: false, reason: 'already_paid', currentBalance: current };
    }
    if (amount > current) {
      await conn.rollback();
      return { ok: false, reason: 'overpay', currentBalance: current };
    }
    const next = Number((current - amount).toFixed(2));
    const nextStatus: BalanceStatus = next <= 0 ? 'PD' : 'UP';
    if (payoption) {
      await conn.query<ResultSetHeader>(
        `UPDATE water_tranheader
           SET wth_balanceamt = ?, wth_balancestatus = ?, wth_payoption = ?
         WHERE wth_docno = ?`,
        [next, nextStatus, payoption, docno]
      );
    } else {
      await conn.query<ResultSetHeader>(
        `UPDATE water_tranheader
           SET wth_balanceamt = ?, wth_balancestatus = ?
         WHERE wth_docno = ?`,
        [next, nextStatus, docno]
      );
    }
    await conn.commit();
    return { ok: true, balanceamt: next, balancestatus: nextStatus };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};
