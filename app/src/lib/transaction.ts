import { api } from "./api";
import type { TxnHeader, TxnWithDetails, PayOption } from "./sales";

export type {
  TxnHeader,
  TxnDetail,
  TxnWithDetails,
  TxnType,
  PayOption,
} from "./sales";

export interface CloseLineUpdate {
  seqno: number;
  qtypickup: number | null;
}

export async function closeTransaction(
  docno: string,
  lines: CloseLineUpdate[],
): Promise<TxnHeader> {
  const { transaction } = await api.patch<{ transaction: TxnHeader }>(
    `/api/transactions/${encodeURIComponent(docno)}/close`,
    { lines },
  );
  return transaction;
}

export async function listTransactions(): Promise<TxnHeader[]> {
  const { transactions } = await api.get<{ transactions: TxnHeader[] }>(
    "/api/transactions",
  );
  return transactions;
}

export async function getTransaction(docno: string): Promise<TxnWithDetails> {
  const { transaction } = await api.get<{ transaction: TxnWithDetails }>(
    `/api/transactions/${encodeURIComponent(docno)}`,
  );
  return transaction;
}

export async function collectSalePayment(
  docno: string,
  amount: number,
  payoption: PayOption | null = null,
): Promise<TxnHeader> {
  const { transaction } = await api.patch<{ transaction: TxnHeader }>(
    `/api/transactions/${encodeURIComponent(docno)}/collect`,
    { amount, payoption },
  );
  return transaction;
}

export interface EditLineInput {
  wr_code: string;
  qty: number;
  uprice: number;
}

export interface EditTransactionInput {
  cuscode?: string | null;
  type?: "WI" | "PU" | "DL";
  payoption?: PayOption | null;
  date?: string;
  lines: EditLineInput[];
}

export async function editTransaction(
  docno: string,
  input: EditTransactionInput,
): Promise<TxnWithDetails> {
  const { transaction } = await api.patch<{ transaction: TxnWithDetails }>(
    `/api/transactions/${encodeURIComponent(docno)}`,
    input,
  );
  return transaction;
}

export async function deleteTransaction(docno: string): Promise<void> {
  await api.delete(`/api/transactions/${encodeURIComponent(docno)}`);
}
