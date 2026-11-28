import { api } from "./api";
import type { TxnWithDetails } from "./sales";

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
  wth_type: "WI" | "PU" | "DL";
  wth_totalamt: number;
  wth_balanceamt: number;
  wth_payoption: string | null;
  wth_status: string;
  wth_datecreated: string;
}

export async function listSoaCustomers(): Promise<SoaCustomer[]> {
  const { customers } = await api.get<{ customers: SoaCustomer[] }>("/api/soa");
  return customers;
}

export async function listSoaTransactions(
  cusCode: string,
): Promise<SoaTransaction[]> {
  const { transactions } = await api.get<{ transactions: SoaTransaction[] }>(
    `/api/soa/${encodeURIComponent(cusCode)}`,
  );
  return transactions;
}

export async function getSoaTransaction(
  docno: string,
): Promise<TxnWithDetails> {
  const { transaction } = await api.get<{ transaction: TxnWithDetails }>(
    `/api/soa/txn/${encodeURIComponent(docno)}`,
  );
  return transaction;
}
