import { RowDataPacket, ResultSetHeader, pool } from '../config/database';

export type PosTxnType = 'WI' | 'PU' | 'DL';
export type PosPayOption = 'CS' | 'QR' | 'GC' | 'CH';

export interface PosTxnLineInput {
  wr_code: string;
  qty: number;
  uprice: number;
}

export interface CreatePosTxnInput {
  stncode: string | null;
  cuscode: string | null;
  type: PosTxnType;
  payoption: PosPayOption | null;
  totalamt: number;
  userid: number | null;
  lines: PosTxnLineInput[];
  paylater: boolean;
  date: string | null;
  closed: boolean;
}

export interface CreatedPosTxn {
  wth_refno: number;
  wth_docno: string;
}

const currentYYMM = (): string => {
  const now = new Date();
  const yy = String(now.getFullYear() % 100).padStart(2, '0');
  const mm = String(now.getMonth() + 1).padStart(2, '0');
  return `${yy}${mm}`;
};

/**
 * Peeks at the highest existing docno for the current YYMM prefix and
 * returns the next in sequence. Safe inside a transaction when the caller
 * holds UPDLOCK/HOLDLOCK on water_tranheader, otherwise two concurrent
 * sales in the same minute could collide — guard the INSERT with a unique
 * index on wth_docno and retry on duplicate-key.
 */
export const nextDocNo = async (yymm: string): Promise<string> => {
  const prefix = yymm;
  const [rows] = await pool.query<RowDataPacket>(
    `SELECT TOP 1 wth_docno FROM water_tranheader
       WHERE wth_docno LIKE ?
       ORDER BY wth_docno DESC`,
    [`${prefix}%`]
  );
  const last = rows[0]?.wth_docno as string | undefined;
  const seq = last ? Number(last.slice(prefix.length)) + 1 : 1;
  return `${prefix}${String(seq).padStart(8, '0')}`;
};

export const createPosTransaction = async (
  input: CreatePosTxnInput
): Promise<CreatedPosTxn> => {
  const conn = await pool.getConnection();
  try {
    await conn.beginTransaction();

    const docno = await nextDocNo(currentYYMM());
    const status = input.type === 'WI' || input.closed ? 'C' : 'P';
    const balanceamt = input.paylater ? input.totalamt : 0;
    const balancestatus = input.paylater ? 'UP' : 'PD';
    const payoption = input.paylater ? null : input.payoption;

    const dateExpr = input.date ? '?' : 'CAST(SYSUTCDATETIME() AS DATE)';
    const dateParams = input.date ? [input.date] : [];
    const [headerRes] = await conn.query<ResultSetHeader>(
      `INSERT INTO water_tranheader
         (wth_stncode, wth_docno, wth_date, wth_cuscode, wth_type,
          wth_totalamt, wth_balanceamt, wth_balancestatus, wth_payoption, wth_status,
          wth_datecreated, wth_userid)
       VALUES (?, ?, ${dateExpr}, ?, ?, ?, ?, ?, ?, ?,
               SYSUTCDATETIME(), ?)`,
      [
        input.stncode,
        docno,
        ...dateParams,
        input.cuscode,
        input.type,
        input.totalamt,
        balanceamt,
        balancestatus,
        payoption,
        status,
        input.userid,
      ]
    );
    const headerId = headerRes.insertId ?? 0;

    for (let i = 0; i < input.lines.length; i++) {
      const line = input.lines[i];
      const amount = Number((line.uprice * line.qty).toFixed(2));

      await conn.query<ResultSetHeader>(
        `INSERT INTO water_trandetails
           (wtd_stncode, wtd_docno, wtd_seqno, wtd_itemcode,
            wtd_qty, wtd_uprice, wtd_amount)
         VALUES (?, ?, ?, ?, ?, ?, ?)`,
        [
          input.stncode,
          docno,
          i + 1,
          line.wr_code,
          line.qty,
          line.uprice,
          amount,
        ]
      );
    }

    await conn.commit();
    return { wth_refno: headerId, wth_docno: docno };
  } catch (err) {
    await conn.rollback();
    throw err;
  } finally {
    conn.release();
  }
};
