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

export async function listTransactions(
  from?: string,
  to?: string,
): Promise<TxnHeader[]> {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const qs = params.toString();
  const path = qs ? `/api/transactions?${qs}` : "/api/transactions";
  const { transactions } = await api.get<{ transactions: TxnHeader[] }>(path);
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
