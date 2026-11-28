import { Ionicons } from "@expo/vector-icons";
import { useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/products";
import {
  getSoaTransaction,
  listSoaCustomers,
  listSoaTransactions,
  type SoaCustomer,
  type SoaTransaction,
} from "@/lib/soa";
import type { TxnWithDetails } from "@/lib/sales";

const TYPE_LABEL: Record<string, string> = {
  WI: "Walk-in",
  PU: "Pickup",
  DL: "Delivery",
};

const COLS = {
  code: 1.1,
  name: 2.0,
  type: 1.0,
  contact: 1.6,
  oldest: 1.3,
  open: 0.7,
  balance: 1.3,
};

export default function SoaScreen() {
  const [rows, setRows] = useState<SoaCustomer[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState<SoaCustomer | null>(null);
  const [detail, setDetail] = useState<SoaTransaction[]>([]);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [txnSelected, setTxnSelected] = useState<string | null>(null);
  const [txnDetail, setTxnDetail] = useState<TxnWithDetails | null>(null);
  const [txnLoading, setTxnLoading] = useState(false);
  const [txnError, setTxnError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await listSoaCustomers());
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load SOA.");
    }
  }, []);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  useFocusEffect(
    useCallback(() => {
      void load();
    }, [load]),
  );

  async function handleRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return rows;
    return rows.filter(
      (r) =>
        r.cus_name.toLowerCase().includes(q) ||
        r.cus_code.toLowerCase().includes(q) ||
        (r.cus_contactno ?? "").toLowerCase().includes(q),
    );
  }, [rows, query]);

  const totals = useMemo(() => {
    let balance = 0;
    let count = 0;
    for (const r of visible) {
      balance += Number(r.balance_due) || 0;
      count += Number(r.open_count) || 0;
    }
    return { balance, customers: visible.length, openCount: count };
  }, [visible]);

  async function openDetail(customer: SoaCustomer) {
    setSelected(customer);
    setDetail([]);
    setDetailError(null);
    setDetailLoading(true);
    setTxnSelected(null);
    setTxnDetail(null);
    setTxnError(null);
    try {
      setDetail(await listSoaTransactions(customer.cus_code));
    } catch (err) {
      setDetailError(
        err instanceof ApiError ? err.message : "Could not load transactions.",
      );
    } finally {
      setDetailLoading(false);
    }
  }

  async function openTxn(docno: string) {
    setTxnSelected(docno);
    setTxnDetail(null);
    setTxnError(null);
    setTxnLoading(true);
    try {
      setTxnDetail(await getSoaTransaction(docno));
    } catch (err) {
      setTxnError(
        err instanceof ApiError ? err.message : "Could not load transaction.",
      );
    } finally {
      setTxnLoading(false);
    }
  }

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-brand-50">
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <View className="flex-1 bg-brand-50">
      <View className="border-b border-slate-200 bg-white px-4 py-3">
        <View className="flex-row items-center rounded-xl border border-slate-200 bg-white px-3">
          <Ionicons name="search-outline" size={16} color="#64748b" />
          <TextInput
            value={query}
            onChangeText={setQuery}
            placeholder="Search customer, code, or contact"
            className="ml-2 flex-1 py-2.5 text-sm text-slate-900"
          />
          {query ? (
            <Pressable onPress={() => setQuery("")} hitSlop={8}>
              <Ionicons name="close-circle" size={16} color="#94a3b8" />
            </Pressable>
          ) : null}
        </View>
      </View>

      <FlatList
        data={visible}
        keyExtractor={(r) => r.cus_code}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        ListHeaderComponent={
          <View>
            {error ? (
              <View className="m-3 rounded-xl border border-red-200 bg-red-50 p-3">
                <Text className="text-sm text-red-700">{error}</Text>
              </View>
            ) : null}
            <View className="flex-row flex-wrap gap-2 p-3">
              <View className="min-w-[48%] flex-1 rounded-xl border border-rose-200 bg-rose-50 p-3">
                <Text className="text-[10px] font-semibold uppercase tracking-wide text-rose-700">
                  Total receivables
                </Text>
                <Text className="text-xl font-bold text-rose-700">
                  {formatPeso(totals.balance)}
                </Text>
              </View>
              <View className="min-w-[48%] flex-1 rounded-xl border border-slate-200 bg-white p-3">
                <Text className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Customers
                </Text>
                <Text className="text-xl font-bold text-slate-900">
                  {totals.customers}
                </Text>
                <Text className="text-[11px] text-slate-500">
                  {totals.openCount} open transactions
                </Text>
              </View>
            </View>
            <View className="flex-row border-b border-slate-200 bg-slate-100 px-3 py-2">
              <Text
                style={{ flex: COLS.code }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Code
              </Text>
              <Text
                style={{ flex: COLS.name }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Customer
              </Text>
              <Text
                style={{ flex: COLS.type }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Type
              </Text>
              <Text
                style={{ flex: COLS.contact }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Contact
              </Text>
              <Text
                style={{ flex: COLS.oldest }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Oldest
              </Text>
              <Text
                style={{ flex: COLS.open }}
                className="pr-2 text-right text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Open
              </Text>
              <Text
                style={{ flex: COLS.balance }}
                className="text-right text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Balance
              </Text>
            </View>
          </View>
        }
        ListEmptyComponent={
          <View className="mt-16 items-center">
            <Ionicons name="checkmark-done-outline" size={40} color="#94a3b8" />
            <Text className="mt-2 text-sm text-slate-500">
              No outstanding balances.
            </Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const zebra = index % 2 === 0 ? "bg-white" : "bg-slate-50";
          return (
            <Pressable
              onPress={() => openDetail(item)}
              className={`flex-row items-center border-b border-slate-100 px-3 py-2.5 active:bg-brand-50 ${zebra}`}
            >
              <Text
                style={{ flex: COLS.code }}
                className="pr-2 text-sm text-slate-700"
                numberOfLines={1}
              >
                {item.cus_code}
              </Text>
              <Text
                style={{ flex: COLS.name }}
                className="pr-2 text-sm font-semibold text-slate-900"
                numberOfLines={1}
              >
                {item.cus_name}
              </Text>
              <Text
                style={{ flex: COLS.type }}
                className="pr-2 text-sm text-slate-700"
                numberOfLines={1}
              >
                {item.cus_type_name ?? "—"}
              </Text>
              <Text
                style={{ flex: COLS.contact }}
                className="pr-2 text-sm text-slate-700"
                numberOfLines={1}
              >
                {item.cus_contactno ?? "—"}
              </Text>
              <Text
                style={{ flex: COLS.oldest }}
                className="pr-2 text-sm text-slate-700"
                numberOfLines={1}
              >
                {item.oldest_unpaid ? formatDate(item.oldest_unpaid) : "—"}
              </Text>
              <Text
                style={{ flex: COLS.open }}
                className="pr-2 text-right text-sm font-semibold text-slate-700"
                numberOfLines={1}
              >
                {item.open_count}
              </Text>
              <Text
                style={{ flex: COLS.balance }}
                className="text-right text-sm font-bold text-rose-700"
                numberOfLines={1}
              >
                {formatPeso(Number(item.balance_due) || 0)}
              </Text>
            </Pressable>
          );
        }}
      />

      <Modal
        visible={selected !== null}
        transparent
        animationType="none"
        onRequestClose={() => setSelected(null)}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-start justify-between">
              <View className="flex-1 pr-2">
                <Text className="text-lg font-bold text-slate-900">
                  {selected?.cus_name ?? ""}
                </Text>
                <Text className="text-[11px] text-slate-500">
                  {selected?.cus_code}
                  {selected?.cus_type_name
                    ? ` · ${selected.cus_type_name}`
                    : ""}
                </Text>
              </View>
              <Pressable
                onPress={() => setSelected(null)}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-100"
              >
                <Ionicons name="close" size={20} color="#475569" />
              </Pressable>
            </View>

            <View className="mt-3 flex-row gap-4">
              <View className="flex-1">
                {selected ? (
                  <View className="rounded-xl bg-rose-50 px-3 py-2">
                    <Text className="text-[11px] font-semibold uppercase tracking-wide text-rose-600">
                      Total due
                    </Text>
                    <Text className="text-2xl font-bold text-rose-700">
                      {formatPeso(Number(selected.balance_due) || 0)}
                    </Text>
                    <Text className="text-[11px] text-rose-600">
                      {selected.open_count} open transaction
                      {selected.open_count === 1 ? "" : "s"}
                    </Text>
                  </View>
                ) : null}

                <Text className="mb-1 mt-4 text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Open transactions
                </Text>
                {detailLoading ? (
                  <View className="py-6">
                    <ActivityIndicator />
                  </View>
                ) : detailError ? (
                  <Text className="py-2 text-xs text-red-600">
                    {detailError}
                  </Text>
                ) : detail.length === 0 ? (
                  <Text className="py-2 text-xs text-slate-400">
                    No unpaid transactions.
                  </Text>
                ) : (
                  <ScrollView style={{ maxHeight: 360 }}>
                    {detail.map((t) => {
                      const active = txnSelected === t.wth_docno;
                      return (
                        <Pressable
                          key={t.wth_docno}
                          onPress={() => openTxn(t.wth_docno)}
                          className={`mb-1 flex-row items-center rounded-lg border px-3 py-2 ${
                            active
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
                          <View className="items-end">
                            <Text className="text-sm font-bold text-rose-700">
                              {formatPeso(Number(t.wth_balanceamt) || 0)}
                            </Text>
                            <Text className="text-[10px] text-slate-400">
                              of {formatPeso(Number(t.wth_totalamt) || 0)}
                            </Text>
                          </View>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </View>

              <View className="flex-1 rounded-xl border border-slate-200 bg-slate-50 p-3">
                {txnSelected === null ? (
                  <View className="flex-1 items-center justify-center py-8">
                    <Ionicons
                      name="receipt-outline"
                      size={28}
                      color="#94a3b8"
                    />
                    <Text className="mt-2 text-xs text-slate-400">
                      Select a transaction to view details
                    </Text>
                  </View>
                ) : txnLoading ? (
                  <View className="py-8">
                    <ActivityIndicator />
                  </View>
                ) : txnError ? (
                  <Text className="text-xs text-red-600">{txnError}</Text>
                ) : txnDetail ? (
                  <View>
                    <View className="items-center">
                      <Text className="text-base font-bold uppercase tracking-wide text-slate-900">
                        #{txnDetail.header.wth_docno}
                      </Text>
                      <Text className="text-[11px] text-slate-500">
                        {formatDate(txnDetail.header.wth_date)} ·{" "}
                        {TYPE_LABEL[txnDetail.header.wth_type] ??
                          txnDetail.header.wth_type}
                      </Text>
                    </View>

                    <View className="my-3 border-t border-dashed border-slate-300" />

                    <View className="flex-row justify-between">
                      <Text className="text-[11px] text-slate-500">
                        Total amount
                      </Text>
                      <Text className="text-[11px] font-semibold text-slate-800">
                        {formatPeso(Number(txnDetail.header.wth_totalamt) || 0)}
                      </Text>
                    </View>
                    <View className="mt-0.5 flex-row justify-between">
                      <Text className="text-[11px] text-slate-500">
                        Balance due
                      </Text>
                      <Text className="text-[11px] font-semibold text-rose-700">
                        {formatPeso(
                          Number(txnDetail.header.wth_balanceamt) || 0,
                        )}
                      </Text>
                    </View>
                    <View className="mt-0.5 flex-row justify-between">
                      <Text className="text-[11px] text-slate-500">
                        Payment
                      </Text>
                      <Text className="text-[11px] font-semibold text-slate-800">
                        {txnDetail.header.wth_payoption ?? "—"}
                      </Text>
                    </View>

                    <View className="my-3 border-t border-dashed border-slate-300" />

                    <Text className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                      Items
                    </Text>
                    <ScrollView style={{ maxHeight: 220 }} className="mt-1">
                      {txnDetail.details.map((d) => (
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
                    </ScrollView>
                  </View>
                ) : null}
              </View>
            </View>

            <Pressable
              onPress={() => setSelected(null)}
              className="mt-4 rounded-xl bg-brand-600 px-4 py-3 active:bg-brand-700"
            >
              <Text className="text-center text-sm font-semibold text-white">
                Close
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>
    </View>
  );
}
