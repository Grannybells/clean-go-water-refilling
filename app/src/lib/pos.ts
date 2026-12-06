import { api } from "./api";

export type PosTxnType = "WI" | "PU" | "DL";
export type PosPayOption = "CS" | "QR" | "GC" | "CH";

export interface PosTxnLineInput {
  wr_code: string;
  qty: number;
  uprice: number;
}

export interface CreateTransactionInput {
  stncode: string | null;
  cuscode: string | null;
  type: PosTxnType;
  payoption: PosPayOption | null;
  lines: PosTxnLineInput[];
  paylater?: boolean;
  date?: string | null;
  closed?: boolean;
}

export interface CreatedTransaction {
  wth_refno: number;
  wth_docno: string;
}

export async function createTransaction(
  input: CreateTransactionInput,
): Promise<CreatedTransaction> {
  const { transaction } = await api.post<{ transaction: CreatedTransaction }>(
    "/api/pos",
    input,
  );
  return transaction;
}
