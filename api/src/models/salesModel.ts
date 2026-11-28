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

export type WthStatus = 'C' | 'P' | 'D';
export type BalanceStatus = 'PD' | 'UP';

const TXN_HEADER_SELECT = `
  SELECT h.wth_refno, h.wth_stncode, h.wth_docno, h.wth_date, h.wth_cuscode,
         h.wth_type, h.wth_totalamt, h.wth_balanceamt, h.wth_balancestatus, h.wth_payoption, h.wth_status,
         h.wth_datecreated, h.wth_userid,
         c.cus_name AS customer_name
    FROM water_tranheader h
    LEFT JOIN CustomerInfo c ON c.cus_code = h.wth_cuscode
`;

/**
 * List sales rows for the given branch (or all branches when branchId is null).
 * When both `from` and `to` are provided, filters by the business date
 * `wth_date` (which respects backdated entries). When omitted, returns every
 * row — the caller is expected to decide whether that's acceptable.
 */
export const listTransactions = async (
  branchId: string | null,
  from?: string | null,
  to?: string | null
): Promise<TxnHeader[]> => {
  const clauses: string[] = [];
  const params: unknown[] = [];
  if (branchId) {
    clauses.push('h.wth_stncode = ?');
    params.push(branchId);
  }
  if (from && to) {
    clauses.push('CAST(h.wth_date AS DATE) BETWEEN ? AND ?');
    params.push(from, to);
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const [rows] = await pool.query<RowDataPacket>(
    `${TXN_HEADER_SELECT}
       ${where}
       ORDER BY h.wth_datecreated DESC`,
    params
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

export interface UpdateSaleInput {
  status?: WthStatus;
  balancestatus?: BalanceStatus;
}

export const updateSale = async (
  docno: string,
  input: UpdateSaleInput
): Promise<number> => {
  const sets: string[] = [];
  const values: unknown[] = [];
  if (input.status) {
    sets.push('wth_status = ?');
    values.push(input.status);
  }
  if (input.balancestatus) {
    sets.push('wth_balancestatus = ?');
    values.push(input.balancestatus);
    if (input.balancestatus === 'PD') {
      sets.push('wth_balanceamt = 0');
    }
  }
  if (sets.length === 0) return 0;
  values.push(docno);
  const [result] = await pool.query<ResultSetHeader>(
    `UPDATE water_tranheader SET ${sets.join(', ')} WHERE wth_docno = ?`,
    values
  );
  return result.affectedRows ?? 0;
};
