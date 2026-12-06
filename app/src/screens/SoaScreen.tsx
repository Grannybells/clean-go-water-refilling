import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  FlatList,
  Pressable,
  RefreshControl,
  Text,
  TextInput,
  View,
} from "react-native";

import { ApiError } from "@/lib/api";
import { formatDate } from "@/lib/dates";
import { formatPeso } from "@/lib/products";
import { listSoaCustomers, type SoaCustomer } from "@/lib/soa";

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

  function openDetail(customer: SoaCustomer) {
    router.push({
      pathname: "/soa/[cus_code]",
      params: {
        cus_code: customer.cus_code,
        cus_name: customer.cus_name,
        cus_type_name: customer.cus_type_name ?? "",
        cus_contactno: customer.cus_contactno ?? "",
        balance_due: String(Number(customer.balance_due) || 0),
        open_count: String(customer.open_count),
      },
    });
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

      <FlatList
        data={visible}
        keyExtractor={(r) => r.cus_code}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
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
    </View>
  );
}
