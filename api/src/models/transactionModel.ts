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
export type PayOption = 'CS' | 'QR' | 'GC' | 'CH';
export type WthStatus = 'C' | 'P';
export type BalanceStatus = 'PD' | 'UP';

export interface CloseLineUpdate {
  seqno: number;
  qtypickup: number | null;
}

export interface EditLineInput {
  wr_code: string;
  qty: number;
  uprice: number;
}

export interface EditTxnInput {
  cuscode?: string | null;
  type?: TxnType;
  payoption?: PayOption | null;
  date?: string;
  lines: EditLineInput[];
}

export type EditResult =
  | { ok: true }
  | { ok: false; reason: 'not_found' };

export type DeleteResult =
  | { ok: true; deletedDetails: number }
  | { ok: false; reason: 'not_found' };

export type CloseResult =
  | { ok: true; affected: number; nextStatus: 'C' }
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
 * List all transactions for the branch (or everything for an owner).
 * Ordered newest-entered first by wth_datecreated. Date range filtering
 * is applied on the client against wth_date so backdated entries still
 * appear when the client picks a matching range.
 */
export const listTransactions = async (
  branchId: string | null
): Promise<TxnHeader[]> => {
  if (branchId) {
    const [rows] = await pool.query<RowDataPacket>(
      `${TXN_HEADER_SELECT}
         WHERE h.wth_stncode = ?
         ORDER BY h.wth_datecreated DESC`,
      [branchId]
    );
    return rows as TxnHeader[];
  }
  const [rows] = await pool.query<RowDataPacket>(
    `${TXN_HEADER_SELECT}
       ORDER BY h.wth_datecreated DESC`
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
 * Line items for every transaction whose business date (wth_date) or
 * entry date (wth_datecreated) falls in the range. Used by the shift report;
 * the client narrows the result to the transactions it is showing. Omit
 * from/to for all dates.
 */
export const listDetailsInRange = async (
  branchId: string | null,
  from: string | null,
  to: string | null
): Promise<TxnDetail[]> => {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (branchId) {
    clauses.push('h.wth_stncode = ?');
    params.push(branchId);
  }
  if (from && to) {
    clauses.push(
      `(CAST(h.wth_date AS DATE) BETWEEN ? AND ?
        OR CAST(h.wth_datecreated AS DATE) BETWEEN ? AND ?)`
    );
    params.push(from, to, from, to);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const [rows] = await pool.query<RowDataPacket>(
    `SELECT d.wtd_refno, d.wtd_stncode, d.wtd_docno, d.wtd_seqno, d.wtd_itemcode,
            d.wtd_qty, d.wtd_uprice, d.wtd_amount,
            p.wr_desc
       FROM water_trandetails d
       JOIN water_tranheader h ON h.wth_docno = d.wtd_docno
       LEFT JOIN pdtitem_water p ON p.wr_code = d.wtd_itemcode
       ${where}
       ORDER BY d.wtd_docno, d.wtd_seqno ASC`,
    params
  );
  return rows as TxnDetail[];
};

/**
 * Closes a pending pickup or delivery transaction. Both terminal states
 * resolve to wth_status = 'C' — delivery no longer has its own 'D' status.
 * Line qtypickup updates are applied in the same DB transaction.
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
    const row = rows[0] as { wth_type: TxnType; wth_status: string } | undefined;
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
    const nextStatus = 'C' as const;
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

/**
 * Replaces a transaction's header fields + all line items atomically.
 * Recomputes wth_totalamt from the new lines. Preserves the amount already
 * collected: new_balanceamt = max(0, new_total - (old_total - old_balance)),
 * flipping wth_balancestatus accordingly. Caller must enforce any module
 * gates (e.g., backdate module for date changes) before calling.
 */
export const editTransaction = async (
  docno: string,
  input: EditTxnInput
): Promise<EditResult> => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [headerRows] = await conn.query<RowDataPacket>(
      `SELECT wth_stncode, wth_totalamt, wth_balanceamt
         FROM water_tranheader WITH (UPDLOCK, HOLDLOCK)
        WHERE wth_docno = ?`,
      [docno]
    );
    const header = headerRows[0] as
      | { wth_stncode: string | null; wth_totalamt: number; wth_balanceamt: number }
      | undefined;
    if (!header) {
      await conn.rollback();
      return { ok: false, reason: 'not_found' };
    }

    const newTotal = Number(
      input.lines
        .reduce((sum, l) => sum + Number(l.qty) * Number(l.uprice), 0)
        .toFixed(2)
    );
    const oldTotal = Number(header.wth_totalamt) || 0;
    const oldBalance = Number(header.wth_balanceamt) || 0;
    // Pay Later (payoption=null) resets any prior collection — the balance
    // becomes the full new total and the row flips to unpaid.
    const payLater = input.payoption === null;
    const collected = payLater ? 0 : Math.max(0, oldTotal - oldBalance);
    const newBalance = Number(Math.max(0, newTotal - collected).toFixed(2));
    const newBalanceStatus: BalanceStatus = newBalance <= 0 ? 'PD' : 'UP';

    const sets: string[] = [
      'wth_totalamt = ?',
      'wth_balanceamt = ?',
      'wth_balancestatus = ?',
    ];
    const values: unknown[] = [newTotal, newBalance, newBalanceStatus];
    if (input.cuscode !== undefined) {
      sets.push('wth_cuscode = ?');
      values.push(input.cuscode);
    }
    if (input.type !== undefined) {
      sets.push('wth_type = ?');
      values.push(input.type);
    }
    if (input.payoption !== undefined) {
      sets.push('wth_payoption = ?');
      values.push(input.payoption);
    }
    if (input.date !== undefined) {
      sets.push('wth_date = ?');
      values.push(input.date);
    }
    values.push(docno);

    await conn.query<ResultSetHeader>(
      `UPDATE water_tranheader
         SET ${sets.join(', ')}
       WHERE wth_docno = ?`,
      values
    );

    await conn.query<ResultSetHeader>(
      `DELETE FROM water_trandetails WHERE wtd_docno = ?`,
      [docno]
    );

    for (let i = 0; i < input.lines.length; i++) {
      const line = input.lines[i];
      const amount = Number(
        (Number(line.qty) * Number(line.uprice)).toFixed(2)
      );
      await conn.query<ResultSetHeader>(
        `INSERT INTO water_trandetails
           (wtd_stncode, wtd_docno, wtd_seqno, wtd_itemcode,
            wtd_qty, wtd_uprice, wtd_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          header.wth_stncode,
          docno,
          i + 1,
          line.wr_code,
          Number(line.qty),
          Number(line.uprice),
          amount,
        ]
      );
    }

    await conn.commit();
    return { ok: true };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};

/**
 * Deletes a transaction's details then its header in a single DB transaction.
 * Unconditional — the caller enforces module/permission checks.
 */
export const deleteTransaction = async (
  docno: string
): Promise<DeleteResult> => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const [detailsRes] = await conn.query<ResultSetHeader>(
      `DELETE FROM water_trandetails WHERE wtd_docno = ?`,
      [docno]
    );
    const [headerRes] = await conn.query<ResultSetHeader>(
      `DELETE FROM water_tranheader WHERE wth_docno = ?`,
      [docno]
    );

    if ((headerRes.affectedRows ?? 0) === 0) {
      await conn.rollback();
      return { ok: false, reason: 'not_found' };
    }

    await conn.commit();
    return { ok: true, deletedDetails: detailsRes.affectedRows ?? 0 };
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
