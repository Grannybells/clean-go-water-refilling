import { Ionicons } from "@expo/vector-icons";
import { useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Pressable,
  ScrollView,
  Text,
  TextInput,
  View,
} from "react-native";

import { ApiError } from "@/lib/api";
import { getCustomerRates, saveCustomerRates } from "@/lib/customers";
import { formatPeso } from "@/lib/products";
import type {
  Customer,
  CustomerRateInput,
  CustomerRateRow,
} from "@/types/customer";

/**
 * Water-rate editor for one customer, shown as a tab of the customer edit
 * sheet. Loads the rates when mounted.
 */
type Props = {
  customer: Customer;
  onClose: () => void;
  /** Called after a save with the customer's new number of rates. */
  onSaved?: (cuscode: string, rateCount: number) => void;
  /** Reports how many rows have unsaved changes (for the tab indicator). */
  onChangesCount?: (count: number) => void;
};

type Draft = { pup: string; del: string };

const toText = (v: number | null): string =>
  v === null || v === undefined ? "" : Number(v).toFixed(2);

/** Keep digits and one dot, at most two decimals. */
function sanitize(input: string): string {
  let s = input.replace(/[^0-9.]/g, "");
  const dot = s.indexOf(".");
  if (dot !== -1) {
    s =
      s.slice(0, dot + 1) +
      s
        .slice(dot + 1)
        .replace(/\./g, "")
        .slice(0, 2);
  }
  return s;
}

/** "" → null, a positive amount → number, anything else → "invalid". */
function parse(text: string): number | null | "invalid" {
  const t = text.trim();
  if (!t) return null;
  const n = Number(t);
  if (!Number.isFinite(n) || n <= 0) return "invalid";
  return Math.round(n * 100) / 100;
}

function draftsFrom(rows: CustomerRateRow[]): Record<string, Draft> {
  const out: Record<string, Draft> = {};
  for (const r of rows) {
    out[r.wr_code] = {
      pup: toText(r.cr_pup_uprice),
      del: toText(r.cr_del_uprice),
    };
  }
  return out;
}

export default function CustomerRatesPanel({
  customer,
  onClose,
  onSaved,
  onChangesCount,
}: Props) {
  const [rows, setRows] = useState<CustomerRateRow[]>([]);
  const [drafts, setDrafts] = useState<Record<string, Draft>>({});
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);

  const cuscode = customer.cus_code;

  useEffect(() => {
    let cancelled = false;
    getCustomerRates(cuscode)
      .then((list) => {
        if (cancelled) return;
        setRows(list);
        setDrafts(draftsFrom(list));
      })
      .catch((err) => {
        if (cancelled) return;
        setRows([]);
        setDrafts({});
        setError(
          err instanceof ApiError ? err.message : "Could not load water rates.",
        );
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [cuscode]);

  // Rows whose rate differs from what is saved, plus any invalid inputs.
  const { changes, invalid } = useMemo(() => {
    const changes: CustomerRateInput[] = [];
    const invalid = new Set<string>();
    for (const r of rows) {
      const d = drafts[r.wr_code];
      if (!d) continue;
      const pup = parse(d.pup);
      const del = r.wr_del_uprice === null ? null : parse(d.del);
      if (pup === "invalid") invalid.add(`${r.wr_code}:pup`);
      if (del === "invalid") invalid.add(`${r.wr_code}:del`);
      if (pup === "invalid" || del === "invalid") continue;
      const savedPup =
        r.cr_pup_uprice === null ? null : Number(r.cr_pup_uprice);
      const savedDel =
        r.cr_del_uprice === null ? null : Number(r.cr_del_uprice);
      if (pup !== savedPup || del !== savedDel) {
        changes.push({ wr_code: r.wr_code, pup_uprice: pup, del_uprice: del });
      }
    }
    return { changes, invalid };
  }, [rows, drafts]);

  useEffect(() => {
    onChangesCount?.(changes.length);
  }, [changes.length, onChangesCount]);

  const changedCodes = useMemo(
    () => new Set(changes.map((c) => c.wr_code)),
    [changes],
  );

  function setField(code: string, field: keyof Draft, value: string) {
    setNotice(null);
    setDrafts((prev) => ({
      ...prev,
      [code]: {
        ...(prev[code] ?? { pup: "", del: "" }),
        [field]: sanitize(value),
      },
    }));
  }

  async function handleSave() {
    if (changes.length === 0 || invalid.size > 0) return;
    setSaving(true);
    setError(null);
    setNotice(null);
    try {
      const saved = await saveCustomerRates(cuscode, changes);
      setRows(saved);
      setDrafts(draftsFrom(saved));
      onSaved?.(cuscode, saved.filter((r) => r.cr_refno !== null).length);
      setNotice("Rates saved.");
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not save water rates.",
      );
    } finally {
      setSaving(false);
    }
  }

  const saveDisabled =
    saving || loading || changes.length === 0 || invalid.size > 0;

  return (
    <View style={{ flexShrink: 1 }}>
      <View className="flex-row items-center border-b border-slate-200 bg-slate-100 px-5 py-2">
        <Text className="flex-[2.2] pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Product
        </Text>
        <Text className="flex-1 pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Walk-in / Pickup
        </Text>
        <Text className="flex-1 pr-2 text-xs font-semibold uppercase tracking-wide text-slate-500">
          Delivery
        </Text>
        <View className="w-8" />
      </View>

      <ScrollView
        style={{ flexShrink: 1 }}
        contentContainerStyle={{ paddingBottom: 12 }}
        keyboardShouldPersistTaps="handled"
      >
        {loading ? (
          <View className="items-center py-10">
            <ActivityIndicator />
          </View>
        ) : rows.length === 0 && !error ? (
          <View className="items-center py-10">
            <Text className="text-sm text-slate-500">
              No water products found.
            </Text>
          </View>
        ) : (
          rows.map((r) => {
            const d = drafts[r.wr_code] ?? { pup: "", del: "" };
            const changed = changedCodes.has(r.wr_code);
            const hasSaved = r.cr_refno !== null;
            const noDelivery = r.wr_del_uprice === null;
            const pupBad = invalid.has(`${r.wr_code}:pup`);
            const delBad = invalid.has(`${r.wr_code}:del`);
            const canClear = d.pup !== "" || d.del !== "";
            return (
              <View
                key={r.wr_code}
                className={`flex-row items-center border-b border-slate-100 px-5 py-2.5 ${
                  changed ? "bg-amber-50" : "bg-white"
                }`}
              >
                <View className="flex-[2.2] pr-2">
                  <Text
                    className="text-sm font-semibold text-slate-900"
                    numberOfLines={2}
                  >
                    {r.wr_desc}
                  </Text>
                  <View className="mt-0.5 flex-row items-center gap-1.5">
                    <Text className="text-xs text-slate-500">{r.wr_code}</Text>
                    {changed ? (
                      <Text className="text-[10px] font-semibold uppercase text-amber-700">
                        Unsaved
                      </Text>
                    ) : hasSaved ? (
                      <View className="rounded bg-emerald-100 px-1.5 py-0.5">
                        <Text className="text-[10px] font-semibold uppercase text-emerald-700">
                          Customer rate
                        </Text>
                      </View>
                    ) : null}
                  </View>
                </View>

                <View className="flex-1 pr-2">
                  <TextInput
                    value={d.pup}
                    onChangeText={(v) => setField(r.wr_code, "pup", v)}
                    editable={!saving}
                    keyboardType="decimal-pad"
                    placeholder={Number(r.wr_pup_uprice).toFixed(2)}
                    placeholderTextColor="#94a3b8"
                    className={`rounded-lg border px-3 py-2 text-base text-slate-900 ${
                      pupBad
                        ? "border-red-300 bg-red-50"
                        : d.pup
                          ? "border-emerald-300 bg-emerald-50"
                          : "border-slate-200 bg-slate-50"
                    }`}
                  />
                  <Text className="mt-0.5 text-[11px] text-slate-400">
                    Std {formatPeso(Number(r.wr_pup_uprice))}
                  </Text>
                </View>

                <View className="flex-1 pr-2">
                  {noDelivery ? (
                    <View className="rounded-lg border border-slate-200 bg-slate-100 px-3 py-2">
                      <Text className="text-base text-slate-400">N/A</Text>
                    </View>
                  ) : (
                    <TextInput
                      value={d.del}
                      onChangeText={(v) => setField(r.wr_code, "del", v)}
                      editable={!saving}
                      keyboardType="decimal-pad"
                      placeholder={Number(r.wr_del_uprice).toFixed(2)}
                      placeholderTextColor="#94a3b8"
                      className={`rounded-lg border px-3 py-2 text-base text-slate-900 ${
                        delBad
                          ? "border-red-300 bg-red-50"
                          : d.del
                            ? "border-emerald-300 bg-emerald-50"
                            : "border-slate-200 bg-slate-50"
                      }`}
                    />
                  )}
                  <Text className="mt-0.5 text-[11px] text-slate-400">
                    {noDelivery
                      ? "No delivery"
                      : `Std ${formatPeso(Number(r.wr_del_uprice))}`}
                  </Text>
                </View>

                <Pressable
                  onPress={() => {
                    setField(r.wr_code, "pup", "");
                    setField(r.wr_code, "del", "");
                  }}
                  disabled={saving || !canClear}
                  hitSlop={6}
                  className="h-8 w-8 items-center justify-center rounded-full active:bg-red-50"
                >
                  <Ionicons
                    name="close-circle"
                    size={20}
                    color={canClear ? "#94a3b8" : "#e2e8f0"}
                  />
                </Pressable>
              </View>
            );
          })
        )}
      </ScrollView>

      <View className="border-t border-slate-200 px-5 pb-5 pt-3">
        <Text className="text-xs text-slate-500">
          Leave a price blank to use the standard price. A customer rate
          replaces the volume discount.
        </Text>
        {invalid.size > 0 ? (
          <Text className="mt-1 text-xs font-medium text-red-600">
            Rates must be greater than zero.
          </Text>
        ) : null}
        {notice ? (
          <View className="mt-3 flex-row items-center rounded-xl border border-emerald-200 bg-emerald-50 p-3">
            <Ionicons name="checkmark-circle" size={18} color="#047857" />
            <Text className="ml-2 text-sm font-medium text-emerald-700">
              {notice}
            </Text>
          </View>
        ) : null}
        {error ? (
          <View className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3">
            <Text className="text-sm text-red-700">{error}</Text>
          </View>
        ) : null}
        <View className="mt-3 flex-row gap-3">
          <Pressable
            onPress={onClose}
            disabled={saving}
            className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 active:bg-slate-50"
          >
            <Text className="text-center text-base font-semibold text-slate-700">
              Close
            </Text>
          </Pressable>
          <Pressable
            onPress={handleSave}
            disabled={saveDisabled}
            className={`flex-1 rounded-xl px-4 py-3 ${
              saveDisabled
                ? "bg-brand-500/50"
                : "bg-brand-600 active:bg-brand-700"
            }`}
          >
            {saving ? (
              <ActivityIndicator color="#ffffff" />
            ) : (
              <Text className="text-center text-base font-semibold text-white">
                {changes.length > 0
                  ? `Save ${changes.length} change${changes.length === 1 ? "" : "s"}`
                  : "Save rates"}
              </Text>
            )}
          </Pressable>
        </View>
      </View>
    </View>
  );
}
