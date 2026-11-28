import { RowDataPacket, pool } from '../config/database';

export interface SoaCustomer {
  cus_refno: number;
  cus_code: string;
  cus_name: string;
  cus_contactno: string | null;
  cus_email: string | null;
  cus_branch: string | null;
  cus_type: string;
  cus_type_name: string | null;
  open_count: number;
  balance_due: number;
  oldest_unpaid: string | null;
}

export interface SoaTransaction {
  wth_refno: number;
  wth_docno: string;
  wth_date: string;
  wth_type: 'WI' | 'PU' | 'DL';
  wth_totalamt: number;
  wth_balanceamt: number;
  wth_payoption: string | null;
  wth_status: string;
  wth_datecreated: string;
}

export const listSoaCustomers = async (
  branchId?: string | null
): Promise<SoaCustomer[]> => {
  const params: unknown[] = [];
  let branchClause = '';
  if (branchId) {
    branchClause = 'AND h.wth_stncode = ?';
    params.push(branchId);
  }
  const [rows] = await pool.query<RowDataPacket>(
    `SELECT c.cus_refno, c.cus_code, c.cus_name, c.cus_contactno, c.cus_email,
            c.cus_branch, c.cus_type, t.type AS cus_type_name,
            b.open_count, b.balance_due, b.oldest_unpaid
       FROM CustomerInfo c
       LEFT JOIN customer_type t ON t.customer_refno = c.cus_type
       INNER JOIN (
         SELECT h.wth_cuscode,
                COUNT(*) AS open_count,
                SUM(h.wth_balanceamt) AS balance_due,
                MIN(h.wth_date) AS oldest_unpaid
           FROM water_tranheader h
          WHERE h.wth_balancestatus = 'UP' AND h.wth_cuscode IS NOT NULL ${branchClause}
          GROUP BY h.wth_cuscode
       ) b ON b.wth_cuscode = c.cus_code
      ORDER BY b.balance_due DESC`,
    params
  );
  return rows as SoaCustomer[];
};

export const listSoaTransactions = async (
  cusCode: string,
  branchId?: string | null
): Promise<SoaTransaction[]> => {
  const params: unknown[] = [cusCode];
  let branchClause = '';
  if (branchId) {
    branchClause = 'AND wth_stncode = ?';
    params.push(branchId);
  }
  const [rows] = await pool.query<RowDataPacket>(
    `SELECT wth_refno, wth_docno, wth_date, wth_type, wth_totalamt,
            wth_balanceamt, wth_payoption, wth_status, wth_datecreated
       FROM water_tranheader
      WHERE wth_cuscode = ? AND wth_balancestatus = 'UP' ${branchClause}
      ORDER BY wth_date ASC, wth_datecreated ASC`,
    params
  );
  return rows as SoaTransaction[];
};
