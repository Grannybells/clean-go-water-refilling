import { RowDataPacket, pool } from '../config/database';

/** A row of customerRate: a customer's special price for one water product. */
export interface CustomerRate {
  cr_refno: number;
  cr_cuscode: string;
  cr_code: string;
  cr_pup_uprice: number | null;
  cr_del_uprice: number | null;
}

/** One water product with its standard prices and this customer's rate. */
export interface CustomerRateRow {
  wr_code: string;
  wr_desc: string;
  wr_conttype: string | null;
  wr_pup_uprice: number;
  wr_del_uprice: number | null;
  cr_refno: number | null;
  cr_pup_uprice: number | null;
  cr_del_uprice: number | null;
  cr_createdat: Date | null;
  cr_createdby: string | null;
  cr_updatedat: Date | null;
  cr_updateby: string | null;
}

export interface CustomerRateInput {
  wr_code: string;
  pup_uprice: number | null;
  del_uprice: number | null;
}

/** Rates for one customer, used by the POS to price the cart. */
export const listCustomerRates = async (
  cuscode: string
): Promise<CustomerRate[]> => {
  const [rows] = await pool.query<RowDataPacket>(
    `SELECT cr_refno, cr_cuscode, cr_code, cr_pup_uprice, cr_del_uprice
       FROM customerRate
      WHERE cr_cuscode = ?
      ORDER BY cr_refno ASC`,
    [cuscode]
  );
  return rows as CustomerRate[];
};

/** Every water product, joined with the customer's rate where one exists. */
export const listCustomerRateRows = async (
  cuscode: string
): Promise<CustomerRateRow[]> => {
  const [rows] = await pool.query<RowDataPacket>(
    `SELECT w.wr_code, w.wr_desc, w.wr_conttype,
            w.wr_pup_uprice, w.wr_del_uprice,
            r.cr_refno, r.cr_pup_uprice, r.cr_del_uprice,
            r.cr_createdat, r.cr_createdby, r.cr_updatedat, r.cr_updateby
       FROM pdtitem_water w
       OUTER APPLY (
         SELECT TOP 1 cr.*
           FROM customerRate cr
          WHERE cr.cr_cuscode = ? AND cr.cr_code = w.wr_code
          ORDER BY cr.cr_refno DESC
       ) r
      ORDER BY w.wr_desc ASC`,
    [cuscode]
  );
  return rows as CustomerRateRow[];
};

export const customerCodeExists = async (cuscode: string): Promise<boolean> => {
  const [rows] = await pool.query<RowDataPacket>(
    'SELECT TOP 1 1 AS ok FROM CustomerInfo WHERE cus_code = ?',
    [cuscode]
  );
  return rows.length > 0;
};

export const existingProductCodes = async (codes: string[]): Promise<Set<string>> => {
  if (codes.length === 0) return new Set();
  const [rows] = await pool.query<RowDataPacket>(
    `SELECT wr_code FROM pdtitem_water WHERE wr_code IN (${codes.map(() => '?').join(', ')})`,
    codes
  );
  return new Set(rows.map((r) => r.wr_code as string));
};

/**
 * Save a customer's rates in one transaction. A product whose pickup and
 * delivery rates are both null has its rate removed (standard price applies).
 */
export const saveCustomerRates = async (
  cuscode: string,
  rates: CustomerRateInput[],
  userId: number
): Promise<void> => {
  const by = String(userId);
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();
    for (const r of rates) {
      if (r.pup_uprice === null && r.del_uprice === null) {
        await conn.query(
          'DELETE FROM customerRate WHERE cr_cuscode = ? AND cr_code = ?',
          [cuscode, r.wr_code]
        );
        continue;
      }
      const [updated] = await conn.query(
        `UPDATE customerRate WITH (UPDLOCK, HOLDLOCK)
            SET cr_pup_uprice = ?, cr_del_uprice = ?,
                cr_updatedat = GETDATE(), cr_updateby = ?
          WHERE cr_cuscode = ? AND cr_code = ?`,
        [r.pup_uprice, r.del_uprice, by, cuscode, r.wr_code]
      );
      if ((updated.affectedRows ?? 0) === 0) {
        await conn.query(
          `INSERT INTO customerRate
             (cr_cuscode, cr_code, cr_pup_uprice, cr_del_uprice,
              cr_createdat, cr_createdby)
           VALUES (?, ?, ?, ?, GETDATE(), ?)`,
          [cuscode, r.wr_code, r.pup_uprice, r.del_uprice, by]
        );
      }
    }
    await conn.commit();
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};
