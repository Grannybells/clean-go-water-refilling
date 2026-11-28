import { api } from "./api";

export type TxnType = "WI" | "PU" | "DL";
export type PayOption = "CS" | "QR" | "GC" | "CR";

export interface TxnHeader {
  wth_refno: number;
  wth_stncode: string | null;
  wth_docno: string;
  wth_date: string;
  wth_cuscode: string | null;
  wth_type: TxnType;
  wth_totalamt: number;
  wth_balanceamt: number;
  wth_balancestatus: "PD" | "UP";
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

export interface TxnWithDetails {
  header: TxnHeader;
  details: TxnDetail[];
}

export async function listTransactions(
  from?: string,
  to?: string,
): Promise<TxnHeader[]> {
  const params = new URLSearchParams();
  if (from) params.set("from", from);
  if (to) params.set("to", to);
  const qs = params.toString();
  const path = qs ? `/api/sales?${qs}` : "/api/sales";
  const { transactions } = await api.get<{ transactions: TxnHeader[] }>(path);
  return transactions;
}

export async function getTransaction(docno: string): Promise<TxnWithDetails> {
  const { transaction } = await api.get<{ transaction: TxnWithDetails }>(
    `/api/sales/${encodeURIComponent(docno)}`,
  );
  return transaction;
}

export interface UpdateSaleInput {
  status?: "C" | "P" | "D";
  balancestatus?: "PD" | "UP";
}

export async function updateSale(
  docno: string,
  input: UpdateSaleInput,
): Promise<TxnHeader> {
  const { transaction } = await api.patch<{ transaction: TxnHeader }>(
    `/api/sales/${encodeURIComponent(docno)}`,
    input,
  );
  return transaction;
}

