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
  View,
} from "react-native";

import DatePickerModal from "@/components/DatePickerModal";
import LineChart from "@/components/LineChart";
import { ApiError } from "@/lib/api";
import {
  formatDate,
  formatDateTime,
  monthStartISO,
  shiftISODays,
  todayISODate,
} from "@/lib/dates";
import { formatPeso } from "@/lib/products";
import {
  getTransaction,
  listTransactions,
  type TxnHeader,
  type TxnWithDetails,
} from "@/lib/sales";
import {
  BALANCE_LABEL,
  COLS,
  PAY_LABEL,
  STATUS_LABEL,
  TYPE_LABEL,
  statusClasses,
} from "@/lib/txnDisplay";

type PresetKey = "today" | "7d" | "30d" | "month" | "all";

export default function SalesScreen() {
  const [rows, setRows] = useState<TxnHeader[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"ALL" | "WI" | "PU" | "DL">("ALL");
  const [scopeMode, setScopeMode] = useState<"range" | "all">("range");
  const [from, setFrom] = useState<string>(monthStartISO());
  const [to, setTo] = useState<string>(todayISODate());
  const [rangePickerOpen, setRangePickerOpen] = useState(false);
  const [chartSeries, setChartSeries] = useState<"ALL" | "WI" | "PU" | "DL">(
    "ALL",
  );
  const [selected, setSelected] = useState<TxnWithDetails | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  const load = useCallback(async () => {
    setError(null);
    try {
      const rangeFrom = scopeMode === "all" ? undefined : from;
      const rangeTo = scopeMode === "all" ? undefined : to;
      setRows(await listTransactions(rangeFrom, rangeTo));
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Could not load sales.");
    }
  }, [scopeMode, from, to]);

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

  const totals = useMemo(() => {
    let cashCount = 0;
    let cashAmount = 0;
    let onlineCount = 0;
    let onlineAmount = 0;
    let pendingDelCount = 0;
    let pendingDelAmount = 0;
    let arCount = 0;
    let arAmount = 0;
    for (const r of rows) {
      if (filter !== "ALL" && r.wth_type !== filter) continue;
      const amt = Number(r.wth_totalamt) || 0;
      const bal = Number(r.wth_balanceamt) || 0;
      const paid = r.wth_balancestatus === "PD";
      const unpaid = r.wth_balancestatus === "UP";
      const closed = r.wth_status === "C" || r.wth_status === "D";
      const pending = r.wth_status === "P";
      const pay = r.wth_payoption;
      if (closed && paid && pay === "CS") {
        cashCount += 1;
        cashAmount += amt;
      } else if (
        closed &&
        paid &&
        (pay === "QR" || pay === "GC" || pay === "CR")
      ) {
        onlineCount += 1;
        onlineAmount += amt;
      } else if (
        pending &&
        paid &&
        (pay === "CS" || pay === "QR" || pay === "GC" || pay === "CR")
      ) {
        pendingDelCount += 1;
        pendingDelAmount += amt;
      } else if (closed && unpaid) {
        arCount += 1;
        arAmount += bal;
      }
    }
    const totalSales = cashAmount + onlineAmount + pendingDelAmount;
    return {
      cashCount,
      cashAmount,
      onlineCount,
      onlineAmount,
      pendingDelCount,
      pendingDelAmount,
      arCount,
      arAmount,
      totalSales,
    };
  }, [rows, filter]);

  const dashboard = useMemo(() => {
    type DayBuckets = { ALL: number; WI: number; PU: number; DL: number };
    const byDay = new Map<string, DayBuckets>();
    const byType: Record<"WI" | "PU" | "DL", number> = { WI: 0, PU: 0, DL: 0 };
    let paidCount = 0;
    let unpaidCount = 0;
    for (const r of rows) {
      const day = String(r.wth_date).slice(0, 10);
      const amt = Number(r.wth_totalamt) || 0;
      const bucket = byDay.get(day) ?? { ALL: 0, WI: 0, PU: 0, DL: 0 };
      bucket.ALL += amt;
      if (r.wth_type in byType) {
        const k = r.wth_type as "WI" | "PU" | "DL";
        bucket[k] += amt;
        byType[k] += amt;
      }
      byDay.set(day, bucket);
      if (r.wth_balancestatus === "UP") unpaidCount += 1;
      else paidCount += 1;
    }
    const days: Array<{ day: string } & DayBuckets> = [];
    const chartEnd = scopeMode === "all" ? todayISODate() : to;
    const chartStart =
      scopeMode === "all" ? shiftISODays(chartEnd, -119) : from;
    let cursor = chartStart;
    while (cursor <= chartEnd) {
      const b = byDay.get(cursor) ?? { ALL: 0, WI: 0, PU: 0, DL: 0 };
      days.push({ day: cursor, ...b });
      cursor = shiftISODays(cursor, 1);
      if (days.length > 120) break;
    }
    const maxDay = days.reduce((m, x) => Math.max(m, x.ALL), 0);
    const typeTotal = byType.WI + byType.PU + byType.DL;
    return { days, maxDay, byType, typeTotal, paidCount, unpaidCount };
  }, [rows, from, to, scopeMode]);

  const visible = useMemo(
    () =>
      filter === "ALL" ? rows : rows.filter((r) => r.wth_type === filter),
    [rows, filter],
  );

  const activePreset = useMemo((): PresetKey | null => {
    if (scopeMode === "all") return "all";
    const today = todayISODate();
    if (from === today && to === today) return "today";
    if (to === today) {
      if (from === shiftISODays(today, -6)) return "7d";
      if (from === shiftISODays(today, -29)) return "30d";
      if (from === monthStartISO()) return "month";
    }
    return null;
  }, [scopeMode, from, to]);

  async function openDetail(docno: string) {
    setDetailError(null);
    setDetailLoading(true);
    setSelected({
      header: rows.find((r) => r.wth_docno === docno) as TxnHeader,
      details: [],
    });
    try {
      const txn = await getTransaction(docno);
      setSelected(txn);
    } catch (err) {
      setDetailError(
        err instanceof ApiError ? err.message : "Could not load details.",
      );
    } finally {
      setDetailLoading(false);
    }
  }

  function applyPreset(preset: "today" | "7d" | "30d" | "month" | "all") {
    if (preset === "all") {
      setScopeMode("all");
      return;
    }
    setScopeMode("range");
    const today = todayISODate();
    if (preset === "today") {
      setFrom(today);
      setTo(today);
    } else if (preset === "7d") {
      setFrom(shiftISODays(today, -6));
      setTo(today);
    } else if (preset === "30d") {
      setFrom(shiftISODays(today, -29));
      setTo(today);
    } else {
      setFrom(monthStartISO());
      setTo(today);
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
        <View className="flex-row items-center justify-between gap-2">
          <View className="flex-row gap-2">
            {(["ALL", "WI", "PU", "DL"] as const).map((k) => {
              const active = filter === k;
              return (
                <Pressable
                  key={k}
                  onPress={() => {
                    setFilter(k);
                    setChartSeries(k);
                  }}
                  className={`rounded-full px-3 py-1.5 ${
                    active
                      ? "bg-brand-600"
                      : "border border-slate-200 bg-white active:bg-slate-100"
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      active ? "text-white" : "text-slate-700"
                    }`}
                  >
                    {k === "ALL" ? "All" : TYPE_LABEL[k]}
                  </Text>
                </Pressable>
              );
            })}
          </View>
          <View className="flex-row gap-2">
            <View className="flex-row gap-1.5">
              {(
                [
                  ["today", "Today"],
                  ["7d", "7d"],
                  ["30d", "30d"],
                  ["month", "Month"],
                  ["all", "All"],
                ] as const
              ).map(([key, label]) => {
                const active = activePreset === key;
                return (
                  <Pressable
                    key={key}
                    onPress={() => applyPreset(key)}
                    className={`rounded-full px-2.5 py-1.5 ${
                      active
                        ? "bg-brand-100 active:bg-brand-200"
                        : "bg-slate-100 active:bg-slate-200"
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        active ? "text-brand-700" : "text-slate-600"
                      }`}
                    >
                      {label}
                    </Text>
                  </Pressable>
                );
              })}
            </View>

            {scopeMode === "range" ? (
              <Pressable
                onPress={() => setRangePickerOpen(true)}
                className="flex-row items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1.5 active:bg-brand-100"
              >
                <Ionicons name="calendar-outline" size={13} color="#1858b8" />
                <Text className="text-xs font-semibold text-brand-700">
                  {from === to
                    ? formatDate(from)
                    : `${formatDate(from)} — ${formatDate(to)}`}
                </Text>
              </Pressable>
            ) : (
              <View className="flex-row items-center gap-1.5 rounded-full bg-brand-50 px-2.5 py-1.5">
                <Ionicons name="infinite-outline" size={13} color="#1858b8" />
                <Text className="text-xs font-semibold text-brand-700">
                  All time
                </Text>
              </View>
            )}
          </View>
        </View>
      </View>

      <FlatList
        data={visible}
        keyExtractor={(r) => r.wth_docno}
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
            <View className="gap-3 p-3">
              <View className="flex-row flex-wrap gap-2">
                <View className="min-w-[48%] flex-1 rounded-xl border border-slate-200 bg-white p-3">
                  <Text className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Cash Sales
                  </Text>
                  <Text className="text-lg font-bold text-slate-900">
                    {formatPeso(totals.cashAmount)}
                  </Text>
                  <Text className="text-[11px] text-slate-500">
                    {totals.cashCount} transactions
                  </Text>
                </View>
                <View className="min-w-[48%] flex-1 rounded-xl border border-slate-200 bg-white p-3">
                  <Text className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Online Payment
                  </Text>
                  <Text className="text-lg font-bold text-slate-900">
                    {formatPeso(totals.onlineAmount)}
                  </Text>
                  <Text className="text-[11px] text-slate-500">
                    {totals.onlineCount} transactions
                  </Text>
                </View>
                <View className="min-w-[48%] flex-1 rounded-xl border border-emerald-200 bg-emerald-50 p-3">
                  <Text className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                    Total Sales
                  </Text>
                  <Text className="text-lg font-bold text-emerald-700">
                    {formatPeso(totals.totalSales)}
                  </Text>
                  <Text className="text-[11px] text-emerald-600">
                    Collected
                  </Text>
                </View>
                <View
                  className={`min-w-[48%] flex-1 rounded-xl border p-3 ${
                    totals.pendingDelCount > 0
                      ? "border-sky-200 bg-sky-50"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <Text
                    className={`text-[10px] font-semibold uppercase tracking-wide ${
                      totals.pendingDelCount > 0
                        ? "text-sky-700"
                        : "text-slate-500"
                    }`}
                  >
                    Pending Delivery
                  </Text>
                  <Text
                    className={`text-lg font-bold ${
                      totals.pendingDelCount > 0
                        ? "text-sky-700"
                        : "text-slate-400"
                    }`}
                  >
                    {formatPeso(totals.pendingDelAmount)}
                  </Text>
                  <Text
                    className={`text-[11px] ${
                      totals.pendingDelCount > 0
                        ? "text-sky-600"
                        : "text-slate-500"
                    }`}
                  >
                    {totals.pendingDelCount} transactions
                  </Text>
                </View>
                <View
                  className={`min-w-[48%] flex-1 rounded-xl border p-3 ${
                    totals.arAmount > 0
                      ? "border-rose-200 bg-rose-50"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  <Text
                    className={`text-[10px] font-semibold uppercase tracking-wide ${
                      totals.arAmount > 0 ? "text-rose-700" : "text-slate-500"
                    }`}
                  >
                    Account Receivable
                  </Text>
                  <Text
                    className={`text-lg font-bold ${
                      totals.arAmount > 0 ? "text-rose-700" : "text-slate-400"
                    }`}
                  >
                    {formatPeso(totals.arAmount)}
                  </Text>
                  <Text
                    className={`text-[11px] ${
                      totals.arAmount > 0 ? "text-rose-600" : "text-slate-500"
                    }`}
                  >
                    {totals.arCount} transactions
                  </Text>
                </View>
                <View className="min-w-[48%] flex-1 rounded-xl border border-slate-200 bg-white p-3">
                  <Text className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Paid / Unpaid
                  </Text>
                  <Text className="text-lg font-bold text-slate-900">
                    {dashboard.paidCount}
                    <Text className="text-sm text-slate-400"> / </Text>
                    <Text className="text-rose-600">
                      {dashboard.unpaidCount}
                    </Text>
                  </Text>
                  <View className="mt-1 h-1.5 overflow-hidden rounded-full bg-slate-100">
                    <View
                      className="h-full bg-emerald-500"
                      style={{
                        width: `${
                          dashboard.paidCount + dashboard.unpaidCount > 0
                            ? (dashboard.paidCount /
                                (dashboard.paidCount + dashboard.unpaidCount)) *
                              100
                            : 0
                        }%`,
                      }}
                    />
                  </View>
                </View>
              </View>

              <View className="rounded-xl border border-slate-200 bg-white p-3">
                <View className="mb-2 flex-row items-center justify-between">
                  <Text className="text-xs font-semibold uppercase tracking-wide text-slate-600">
                    Sales by day
                  </Text>
                  <Text className="text-[10px] text-slate-400">
                    peak {formatPeso(dashboard.maxDay)}
                  </Text>
                </View>
                <View className="mb-2 flex-row gap-1.5">
                  {(
                    [
                      ["ALL", "All", "#1858b8"],
                      ["WI", "Walk-in", "#10b981"],
                      ["PU", "Pickup", "#d97706"],
                      ["DL", "Delivery", "#0284c7"],
                    ] as const
                  ).map(([key, label, color]) => {
                    const active = chartSeries === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => setChartSeries(key)}
                        className={`flex-row items-center gap-1 rounded-full border px-2 py-1 ${
                          active
                            ? "border-slate-300 bg-slate-100"
                            : "border-slate-200 bg-white active:bg-slate-50"
                        }`}
                      >
                        <View
                          style={{
                            width: 8,
                            height: 8,
                            borderRadius: 4,
                            backgroundColor: color,
                          }}
                        />
                        <Text
                          className={`text-[11px] font-semibold ${
                            active ? "text-slate-800" : "text-slate-600"
                          }`}
                        >
                          {label}
                        </Text>
                      </Pressable>
                    );
                  })}
                </View>
                <LineChart
                  series={[
                    {
                      color:
                        chartSeries === "ALL"
                          ? "#1858b8"
                          : chartSeries === "WI"
                            ? "#10b981"
                            : chartSeries === "PU"
                              ? "#d97706"
                              : "#0284c7",
                      data: dashboard.days.map((d) => {
                        const [y, m, dd] = d.day.split("-").map(Number);
                        const weekday = new Date(
                          y,
                          m - 1,
                          dd,
                        ).toLocaleDateString(undefined, { weekday: "short" });
                        return {
                          label: `${weekday}-${String(dd).padStart(2, "0")}`,
                          value: d[chartSeries],
                        };
                      }),
                    },
                  ]}
                />
              </View>

              <View className="rounded-xl border border-slate-200 bg-white p-3">
                <Text className="mb-2 text-xs font-semibold uppercase tracking-wide text-slate-600">
                  By order type
                </Text>
                {(
                  [
                    ["WI", "Walk-in", "bg-brand-500"],
                    ["PU", "Pickup", "bg-amber-500"],
                    ["DL", "Delivery", "bg-sky-500"],
                  ] as const
                ).map(([k, label, color]) => {
                  const amt = dashboard.byType[k];
                  const pct =
                    dashboard.typeTotal > 0
                      ? (amt / dashboard.typeTotal) * 100
                      : 0;
                  return (
                    <View key={k} className="mb-2 last:mb-0">
                      <View className="flex-row items-center justify-between">
                        <Text className="text-xs font-medium text-slate-700">
                          {label}
                        </Text>
                        <Text className="text-xs font-semibold text-slate-800">
                          {formatPeso(amt)}{" "}
                          <Text className="text-[10px] text-slate-400">
                            ({pct.toFixed(0)}%)
                          </Text>
                        </Text>
                      </View>
                      <View className="mt-1 h-2 overflow-hidden rounded-full bg-slate-100">
                        <View
                          className={`h-full ${color}`}
                          style={{ width: `${pct}%` }}
                        />
                      </View>
                    </View>
                  );
                })}
              </View>
            </View>
            <View className="flex-row border-b border-slate-200 bg-slate-100 px-3 py-2">
              <Text
                style={{ flex: COLS.doc }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Doc #
              </Text>
              <Text
                style={{ flex: COLS.date }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Date
              </Text>
              <Text
                style={{ flex: COLS.customer }}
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
                style={{ flex: COLS.status }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Status
              </Text>
              <Text
                style={{ flex: COLS.paid }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Paid
              </Text>
              <Text
                style={{ flex: COLS.pay }}
                className="pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Pay
              </Text>
              <Text
                style={{ flex: COLS.amount }}
                className="pr-2 text-right text-xs font-semibold uppercase tracking-wide text-slate-500"
              >
                Amount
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
            <Ionicons name="receipt-outline" size={40} color="#94a3b8" />
            <Text className="mt-2 text-sm text-slate-500">No sales yet.</Text>
          </View>
        }
        renderItem={({ item, index }) => {
          const statusCls = statusClasses(item.wth_status);
          const zebra = index % 2 === 0 ? "bg-white" : "bg-slate-50";
          return (
            <Pressable
              onPress={() => openDetail(item.wth_docno)}
              className={`flex-row items-center border-b border-slate-100 px-3 py-2.5 active:bg-brand-50 ${zebra}`}
            >
              <Text
                style={{ flex: COLS.doc }}
                className="pr-2 text-sm font-semibold text-slate-900"
                numberOfLines={1}
              >
                #{item.wth_docno}
              </Text>
              <Text
                style={{ flex: COLS.date }}
                className="pr-2 text-sm text-slate-700"
                numberOfLines={1}
              >
                {formatDate(item.wth_date)}
              </Text>
              <Text
                style={{ flex: COLS.customer }}
                className="pr-2 text-sm text-slate-700"
                numberOfLines={1}
              >
                {item.customer_name ?? item.wth_cuscode ?? "—"}
              </Text>
              <Text
                style={{ flex: COLS.type }}
                className="pr-2 text-sm text-slate-700"
                numberOfLines={1}
              >
                {TYPE_LABEL[item.wth_type] ?? item.wth_type}
              </Text>
              <Text
                style={{ flex: COLS.status }}
                className={`pr-2 text-sm font-semibold ${statusCls.split(" ")[1]}`}
                numberOfLines={1}
              >
                {STATUS_LABEL[item.wth_status] ?? item.wth_status}
              </Text>
              <Text
                style={{ flex: COLS.paid }}
                className={`pr-2 text-sm font-semibold ${
                  item.wth_balancestatus === "UP"
                    ? "text-rose-700"
                    : "text-emerald-700"
                }`}
                numberOfLines={1}
              >
                {BALANCE_LABEL[item.wth_balancestatus] ??
                  item.wth_balancestatus}
              </Text>
              <Text
                style={{ flex: COLS.pay }}
                className="pr-2 text-sm text-slate-700"
                numberOfLines={1}
              >
                {item.wth_payoption
                  ? (PAY_LABEL[item.wth_payoption] ?? item.wth_payoption)
                  : "—"}
              </Text>
              <Text
                style={{ flex: COLS.amount }}
                className="pr-2 text-right text-sm font-semibold text-slate-900"
                numberOfLines={1}
              >
                {formatPeso(Number(item.wth_totalamt) || 0)}
              </Text>
              <Text
                style={{ flex: COLS.balance }}
                className="text-right text-sm font-semibold text-rose-600"
                numberOfLines={1}
              >
                {item.wth_balancestatus === "UP"
                  ? formatPeso(Number(item.wth_balanceamt) || 0)
                  : ""}
              </Text>
            </Pressable>
          );
        }}
      />

      <DatePickerModal
        visible={rangePickerOpen}
        mode="range"
        rangeValue={{ from, to }}
        title="Date range"
        maxDate={todayISODate()}
        onClose={() => setRangePickerOpen(false)}
        onSelectRange={({ from: f, to: t }) => {
          setFrom(f);
          setTo(t);
          setScopeMode("range");
        }}
      />

      <Modal
        visible={selected !== null}
        transparent
        animationType="none"
        onRequestClose={() => setSelected(null)}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-md rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-bold text-slate-900">Sale</Text>
              <Pressable
                onPress={() => setSelected(null)}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-100"
              >
                <Ionicons name="close" size={20} color="#475569" />
              </Pressable>
            </View>

            {selected ? (
              <View className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                <View className="items-center">
                  <Text className="text-base font-bold uppercase tracking-wide text-slate-900">
                    #{selected.header.wth_docno}
                  </Text>
                  <Text className="text-[11px] text-slate-500">
                    {formatDate(selected.header.wth_date)}
                  </Text>
                  <Text className="text-[10px] text-slate-400">
                    Entered {formatDateTime(selected.header.wth_datecreated)}
                  </Text>
                  {selected.header.customer_name ? (
                    <Text className="mt-1 text-xs font-semibold text-slate-700">
                      {selected.header.customer_name}
                    </Text>
                  ) : null}
                  {selected.header.wth_cuscode ? (
                    <Text className="text-[11px] text-slate-500">
                      {selected.header.wth_cuscode}
                    </Text>
                  ) : null}
                </View>

                <View className="my-3 border-t border-dashed border-slate-300" />

                <View className="flex-row justify-between">
                  <Text className="text-[11px] text-slate-500">Type</Text>
                  <Text className="text-[11px] font-semibold text-slate-800">
                    {TYPE_LABEL[selected.header.wth_type] ??
                      selected.header.wth_type}
                  </Text>
                </View>
                <View className="mt-0.5 flex-row justify-between">
                  <Text className="text-[11px] text-slate-500">Status</Text>
                  <Text className="text-[11px] font-semibold text-slate-800">
                    {STATUS_LABEL[selected.header.wth_status] ??
                      selected.header.wth_status}
                  </Text>
                </View>
                <View className="mt-0.5 flex-row justify-between">
                  <Text className="text-[11px] text-slate-500">Payment</Text>
                  <Text className="text-[11px] font-semibold text-slate-800">
                    {selected.header.wth_payoption
                      ? (PAY_LABEL[selected.header.wth_payoption] ??
                        selected.header.wth_payoption)
                      : "—"}
                  </Text>
                </View>
                <View className="mt-0.5 flex-row justify-between">
                  <Text className="text-[11px] text-slate-500">Branch</Text>
                  <Text className="text-[11px] font-semibold text-slate-800">
                    {selected.header.wth_stncode ?? "—"}
                  </Text>
                </View>
                <View className="mt-0.5 flex-row justify-between">
                  <Text className="text-[11px] text-slate-500">
                    Balance status
                  </Text>
                  <Text
                    className={`text-[11px] font-semibold ${
                      selected.header.wth_balancestatus === "UP"
                        ? "text-rose-700"
                        : "text-emerald-700"
                    }`}
                  >
                    {BALANCE_LABEL[selected.header.wth_balancestatus] ??
                      selected.header.wth_balancestatus}
                  </Text>
                </View>
                {selected.header.wth_balancestatus === "UP" ? (
                  <View className="mt-0.5 flex-row justify-between">
                    <Text className="text-[11px] text-slate-500">
                      Balance due
                    </Text>
                    <Text className="text-[11px] font-semibold text-rose-700">
                      {formatPeso(Number(selected.header.wth_balanceamt))}
                    </Text>
                  </View>
                ) : null}

                <View className="my-3 border-t border-dashed border-slate-300" />

                <Text className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Items
                </Text>
                {detailLoading && selected.details.length === 0 ? (
                  <View className="py-3">
                    <ActivityIndicator />
                  </View>
                ) : detailError ? (
                  <Text className="mt-1 text-xs text-red-600">
                    {detailError}
                  </Text>
                ) : (
                  <ScrollView style={{ maxHeight: 200 }} className="mt-1">
                    {selected.details.map((d) => (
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
                )}

                <View className="my-3 border-t border-dashed border-slate-300" />

                <View className="flex-row justify-between">
                  <Text className="text-xs font-medium uppercase tracking-wide text-slate-600">
                    Total
                  </Text>
                  <Text className="text-xl font-bold text-slate-900">
                    {formatPeso(Number(selected.header.wth_totalamt) || 0)}
                  </Text>
                </View>
              </View>
            ) : null}

            <Pressable
              onPress={() => setSelected(null)}
              className="mt-3 rounded-xl bg-brand-600 px-4 py-3 active:bg-brand-700"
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
