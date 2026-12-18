import { Ionicons } from "@expo/vector-icons";
import { router, useLocalSearchParams } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  View,
} from "react-native";

import { ApiError } from "@/lib/api";
import { useRefreshOnFocus } from "@/lib/useRefreshOnFocus";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/products";
import {
  getSoaTransaction,
  listSoaTransactions,
  type SoaTransaction,
} from "@/lib/soa";
import type { TxnWithDetails } from "@/lib/sales";

const TYPE_LABEL: Record<string, string> = {
  WI: "Walk-in",
  PU: "Pickup",
  DL: "Delivery",
};

export default function SoaDetailScreen() {
  const params = useLocalSearchParams<{
    cus_code: string;
    cus_name?: string;
    cus_type_name?: string;
    cus_contactno?: string;
    balance_due?: string;
    open_count?: string;
  }>();
  const cusCode = String(params.cus_code ?? "");
  const cusName = String(params.cus_name ?? "");
  const cusType = params.cus_type_name
    ? String(params.cus_type_name)
    : null;
  const cusContact = params.cus_contactno
    ? String(params.cus_contactno)
    : null;
  const balanceDue = Number(params.balance_due) || 0;
  const openCount = Number(params.open_count) || 0;

  const [transactions, setTransactions] = useState<SoaTransaction[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [selectedDocs, setSelectedDocs] = useState<Set<string>>(new Set());
  const [txnDetails, setTxnDetails] = useState<Record<string, TxnWithDetails>>(
    {},
  );
  const [loadingDocs, setLoadingDocs] = useState<Set<string>>(new Set());
  const [docErrors, setDocErrors] = useState<Record<string, string>>({});

  const load = useCallback(async () => {
    if (!cusCode) return;
    setError(null);
    try {
      setTransactions(await listSoaTransactions(cusCode));
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not load transactions.",
      );
    }
  }, [cusCode]);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  useRefreshOnFocus(load);

  async function handleRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  async function toggleTxn(docno: string) {
    const isSelected = selectedDocs.has(docno);
    const next = new Set(selectedDocs);
    if (isSelected) {
      next.delete(docno);
      setSelectedDocs(next);
      return;
    }
    next.add(docno);
    setSelectedDocs(next);
    if (txnDetails[docno] || loadingDocs.has(docno)) return;
    setLoadingDocs((prev) => {
      const n = new Set(prev);
      n.add(docno);
      return n;
    });
    setDocErrors((prev) => {
      const { [docno]: _removed, ...rest } = prev;
      return rest;
    });
    try {
      const d = await getSoaTransaction(docno);
      setTxnDetails((prev) => ({ ...prev, [docno]: d }));
    } catch (err) {
      setDocErrors((prev) => ({
        ...prev,
        [docno]:
          err instanceof ApiError ? err.message : "Could not load transaction.",
      }));
    } finally {
      setLoadingDocs((prev) => {
        const n = new Set(prev);
        n.delete(docno);
        return n;
      });
    }
  }

  const selectedTotal = useMemo(() => {
    let sum = 0;
    for (const doc of selectedDocs) {
      const t = transactions.find((x) => x.wth_docno === doc);
      if (t) sum += Number(t.wth_balanceamt) || 0;
    }
    return sum;
  }, [selectedDocs, transactions]);

  const selectedList = useMemo(
    () => transactions.filter((t) => selectedDocs.has(t.wth_docno)),
    [transactions, selectedDocs],
  );

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-brand-50">
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-brand-50">
      <View className="flex-row items-center gap-3 border-b border-slate-200 bg-white px-4 py-3">
        <Pressable
          onPress={() => router.back()}
          hitSlop={10}
          className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-100"
        >
          <Ionicons name="arrow-back" size={20} color="#475569" />
        </Pressable>
        <View className="flex-1">
          <Text
            className="text-lg font-bold text-slate-900"
            numberOfLines={1}
          >
            {cusName || cusCode}
          </Text>
          <Text className="text-xs text-slate-500" numberOfLines={1}>
            {cusCode}
            {cusType ? ` · ${cusType}` : ""}
            {cusContact ? ` · ${cusContact}` : ""}
          </Text>
        </View>
      </View>

      <ScrollView
        className="flex-1"
        contentContainerStyle={{ padding: 12 }}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
      >
        {error ? (
          <View className="rounded-xl border border-red-200 bg-red-50 p-3">
            <Text className="text-sm text-red-700">{error}</Text>
          </View>
        ) : null}

        <View className="flex-row gap-3">
          <View className="flex-1">
            <Text className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Open transactions
            </Text>
            {transactions.length === 0 ? (
              <View className="rounded-xl border border-slate-200 bg-white p-4">
                <Text className="text-center text-xs text-slate-400">
                  No unpaid transactions.
                </Text>
              </View>
            ) : (
              transactions.map((t) => {
                const checked = selectedDocs.has(t.wth_docno);
                return (
                  <Pressable
                    key={t.wth_docno}
                    onPress={() => void toggleTxn(t.wth_docno)}
                    className={`mb-1 flex-row items-center rounded-lg border px-3 py-2 ${
                      checked
                        ? "border-brand-500 bg-brand-50"
                        : "border-slate-200 bg-white active:bg-slate-50"
                    }`}
                  >
                    <View className="flex-1 pr-2">
                      <Text
                        className="text-sm font-semibold text-slate-900"
                        numberOfLines={1}
                      >
                        #{t.wth_docno}
                      </Text>
                      <Text className="text-[11px] text-slate-500">
                        {formatDate(t.wth_date)} ·{" "}
                        {TYPE_LABEL[t.wth_type] ?? t.wth_type}
                      </Text>
                    </View>
                    <View className="items-end pr-3">
                      <Text className="text-sm font-bold text-rose-700">
                        {formatPeso(Number(t.wth_balanceamt) || 0)}
                      </Text>
                      <Text className="text-[10px] text-slate-400">
                        of {formatPeso(Number(t.wth_totalamt) || 0)}
                      </Text>
                    </View>
                    <View
                      className={`h-5 w-5 items-center justify-center rounded border ${
                        checked
                          ? "border-brand-600 bg-brand-600"
                          : "border-slate-300 bg-white"
                      }`}
                    >
                      {checked ? (
                        <Ionicons
                          name="checkmark"
                          size={14}
                          color="#ffffff"
                        />
                      ) : null}
                    </View>
                  </Pressable>
                );
              })
            )}

            <View className="mt-3 rounded-xl border border-rose-200 bg-rose-50 p-3">
              <Text className="text-[10px] font-semibold uppercase tracking-wide text-rose-700">
                Total due
              </Text>
              <Text className="text-2xl font-bold text-rose-700">
                {formatPeso(balanceDue)}
              </Text>
              <Text className="text-[11px] text-rose-600">
                {openCount} open transaction{openCount === 1 ? "" : "s"}
              </Text>
            </View>
          </View>

          <View className="flex-1">
            <Text className="mb-1 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
              Selected transactions
            </Text>

            <View className="rounded-xl border border-slate-200 bg-white p-4">
              <View className="items-center">
                <Text className="text-base font-bold uppercase tracking-wide text-slate-900">
                  Statement of Account
                </Text>
                <Text className="text-[11px] text-slate-500">
                  {cusName || cusCode}
                </Text>
                {cusCode ? (
                  <Text className="text-[10px] text-slate-400">
                    {cusCode}
                    {cusType ? ` · ${cusType}` : ""}
                  </Text>
                ) : null}
              </View>

              <View className="my-3 border-t border-dashed border-slate-300" />

              <View className="flex-row justify-between">
                <Text className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                  Selected total
                </Text>
                <Text className="text-xl font-bold text-brand-700">
                  {formatPeso(selectedTotal)}
                </Text>
              </View>
              <Text className="mt-0.5 text-right text-[11px] text-slate-500">
                {selectedDocs.size} of {transactions.length} transaction
                {transactions.length === 1 ? "" : "s"}
              </Text>

              <View className="my-3 border-t border-dashed border-slate-300" />

              {selectedDocs.size === 0 ? (
                <View className="items-center py-6">
                  <Ionicons
                    name="receipt-outline"
                    size={28}
                    color="#94a3b8"
                  />
                  <Text className="mt-2 text-xs text-slate-400">
                    Tick one or more transactions to view details
                  </Text>
                </View>
              ) : (
                selectedList.map((t, idx) => {
                  const docno = t.wth_docno;
                  const detail = txnDetails[docno];
                  const isLoading = loadingDocs.has(docno);
                  const errMsg = docErrors[docno];
                  return (
                    <View key={docno}>
                      {idx > 0 ? (
                        <View className="my-3 border-t border-dashed border-slate-300" />
                      ) : null}
                      <View className="flex-row items-start justify-between">
                        <View className="flex-1 pr-2">
                          <Text className="text-sm font-bold uppercase tracking-wide text-slate-900">
                            #{docno}
                          </Text>
                          <Text className="text-[11px] text-slate-500">
                            {formatDate(t.wth_date)} ·{" "}
                            {TYPE_LABEL[t.wth_type] ?? t.wth_type}
                          </Text>
                        </View>
                        <Text className="text-sm font-bold text-rose-700">
                          {formatPeso(Number(t.wth_balanceamt) || 0)}
                        </Text>
                      </View>

                      {isLoading ? (
                        <View className="py-4">
                          <ActivityIndicator />
                        </View>
                      ) : errMsg ? (
                        <Text className="mt-2 text-xs text-red-600">
                          {errMsg}
                        </Text>
                      ) : detail ? (
                        <>
                          <View className="mt-2 flex-row justify-between">
                            <Text className="text-[11px] text-slate-500">
                              Total amount
                            </Text>
                            <Text className="text-[11px] font-semibold text-slate-800">
                              {formatPeso(
                                Number(detail.header.wth_totalamt) || 0,
                              )}
                            </Text>
                          </View>
                          <View className="mt-0.5 flex-row justify-between">
                            <Text className="text-[11px] text-slate-500">
                              Payment
                            </Text>
                            <Text className="text-[11px] font-semibold text-slate-800">
                              {detail.header.wth_payoption ?? "—"}
                            </Text>
                          </View>

                          <Text className="mt-2 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Items
                          </Text>
                          <View className="mt-1">
                            {detail.details.map((d) => (
                              <View
                                key={`${d.wtd_docno}-${d.wtd_seqno}`}
                                className="flex-row py-1"
                              >
                                <View className="flex-1 pr-2">
                                  <Text
                                    className="text-sm text-slate-900"
                                    numberOfLines={1}
                                  >
                                    {d.wtd_itemcode}
                                  </Text>
                                  {d.wr_desc ? (
                                    <Text
                                      className="text-[11px] text-slate-600"
                                      numberOfLines={1}
                                    >
                                      {d.wr_desc}
                                    </Text>
                                  ) : null}
                                  <Text className="text-[11px] text-slate-500">
                                    {d.wtd_qty} ×{" "}
                                    {formatPeso(Number(d.wtd_uprice) || 0)}
                                  </Text>
                                </View>
                                <Text className="text-sm font-semibold text-slate-900">
                                  {formatPeso(Number(d.wtd_amount) || 0)}
                                </Text>
                              </View>
                            ))}
                          </View>
                        </>
                      ) : null}
                    </View>
                  );
                })
              )}
            </View>
          </View>
        </View>
      </ScrollView>
    </View>
  );
}
