import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
import { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  RefreshControl,
  ScrollView,
  SectionList,
  Text,
  TextInput,
  View,
  useWindowDimensions,
} from "react-native";

import CustomTextInput from "@/components/CustomKeyboard/CustomTextInput";
import CustomerFormModal from "@/components/CustomerFormModal";
import PosDateTime from "@/components/PosDateTime";
import PrinterSetupModal from "@/components/PrinterSetupModal";
import { useTransactionDate } from "@/context/TransactionDateContext";
import { formatDate } from "@/lib/dates";
import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/lib/api";
import { useRefreshOnFocus } from "@/lib/useRefreshOnFocus";
import { listCustomers } from "@/lib/customers";
import {
  customerRateFor,
  formatPeso,
  listCustomerRates,
  listWaterProducts,
  unitPriceFor,
} from "@/lib/products";
import { getCachedSettings } from "@/lib/settings";
import { createTransaction } from "@/lib/pos";
import { printReceipt } from "@/lib/printer";
import type { Customer } from "@/types/customer";
import type {
  CartLine,
  CustomerRateMap,
  Fulfillment,
  WaterProduct,
} from "@/types/product";
import type { Settings } from "@/types/settings";

const CONTTYPE_LABELS: Record<string, string> = {
  G: "Gallon",
  B: "Bottle",
  L: "Pet Bottle",
};
const CONTTYPE_ORDER = ["G", "B", "L"];

function conttypeLabel(code: string | null): string {
  if (!code) return "Other";
  return CONTTYPE_LABELS[code] ?? code;
}

function paymentLabel(
  payment: "cash" | "qr" | "gcash" | "charge" | null,
  payLater: boolean,
): string {
  if (payLater) return "Pay Later (charge)";
  switch (payment) {
    case "cash":
      return "Cash";
    case "qr":
      return "QR.PH";
    case "gcash":
      return "GCash";
    case "charge":
      return "Charge";
    default:
      return "Unpaid — pending";
  }
}

export default function PosScreen() {
  const { hasModule, user } = useAuth();
  const { width: screenWidth, height: screenHeight } = useWindowDimensions();
  const isPortrait = screenHeight > screenWidth;
  const cartWidthPct = isPortrait ? "35%" : "30%";
  const GRID_COLS = isPortrait ? 3 : 4;
  const cellWidthPct = `${100 / GRID_COLS}%` as `${number}%`;
  const [products, setProducts] = useState<WaterProduct[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [mode, setMode] = useState<Fulfillment>("walkin");
  const [filter, setFilter] = useState<string | null>(null);
  const [cart, setCart] = useState<Record<string, CartLine>>({});
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [customer, setCustomer] = useState<Customer | null>(null);
  // Special prices (customerRate) by wr_code, tagged with the customer
  // they were fetched for so a previous customer's rates never apply.
  const [loadedRates, setLoadedRates] = useState<{
    cuscode: string;
    rates: CustomerRateMap;
  } | null>(null);
  const [custQuery, setCustQuery] = useState("");
  const [custFormOpen, setCustFormOpen] = useState(false);
  const [checkoutOpen, setCheckoutOpen] = useState(false);
  const [payment, setPayment] = useState<
    "cash" | "qr" | "gcash" | "charge" | null
  >(null);
  const [payLater, setPayLater] = useState(false);
  const [markClosed, setMarkClosed] = useState(false);
  const [tendered, setTendered] = useState("");
  const { txnDate, isBackdated } = useTransactionDate();
  const [qtyProduct, setQtyProduct] = useState<WaterProduct | null>(null);
  const [qtyInput, setQtyInput] = useState("");

  type TxnSnapshot = {
    ref: string;
    at: Date;
    customer: Customer | null;
    mode: Fulfillment;
    payment: "cash" | "qr" | "gcash" | "charge" | null;
    payLater: boolean;
    tendered: number;
    change: number;
    lines: Array<{ product: WaterProduct; qty: number; unit: number }>;
    subtotal: number;
    itemCount: number;
    txnDate: string | null;
  };
  const [completedTxn, setCompletedTxn] = useState<TxnSnapshot | null>(null);
  const [printState, setPrintState] = useState<
    "idle" | "printing" | "printed" | "failed"
  >("idle");
  const [printError, setPrintError] = useState<string | null>(null);
  const [printerSetupOpen, setPrinterSetupOpen] = useState(false);
  const [deviceSettings, setDeviceSettings] = useState<Settings | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [submitError, setSubmitError] = useState<string | null>(null);

  const canCreateCustomer = hasModule("customer.create");
  const canBackdate = hasModule("water.pos.backdate");

  const cartKey = (p: WaterProduct): string => `${p.wr_refno}-${p.wr_code}`;

  const load = useCallback(async () => {
    setError(null);
    try {
      setProducts(await listWaterProducts());
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not load products.",
      );
    }
  }, []);

  useEffect(() => {
    void (async () => {
      setLoading(true);
      await load();
      setLoading(false);
    })();
  }, [load]);

  useEffect(() => {
    if (mode !== "delivery") return;
    setCart((prev) => {
      const next: typeof prev = {};
      for (const [k, line] of Object.entries(prev)) {
        if (line.product.wr_del_uprice !== null) next[k] = line;
      }
      return next;
    });
  }, [mode]);

  useEffect(() => {
    let cancelled = false;
    listCustomers({ allBranches: true })
      .then((rows) => {
        if (!cancelled) setCustomers(rows);
      })
      .catch(() => {
        if (!cancelled) setCustomers([]);
      });
    void getCachedSettings().then((s) => {
      if (!cancelled) setDeviceSettings(s);
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const selectedCusCode = customer?.cus_code ?? null;
  const ratesReady =
    selectedCusCode === null || loadedRates?.cuscode === selectedCusCode;
  const customerRates = useMemo<CustomerRateMap>(
    () =>
      selectedCusCode !== null && loadedRates?.cuscode === selectedCusCode
        ? loadedRates.rates
        : {},
    [selectedCusCode, loadedRates],
  );

  const loadCustomerRates = useCallback(
    async (cuscode: string | null, isCancelled: () => boolean = () => false) => {
      if (!cuscode) return;
      let rates: CustomerRateMap = {};
      try {
        rates = await listCustomerRates(cuscode);
      } catch {
        // Fall back to standard pricing if rates can't be fetched.
      }
      if (!isCancelled()) setLoadedRates({ cuscode, rates });
    },
    [],
  );

  useEffect(() => {
    if (!selectedCusCode) return;
    let cancelled = false;
    listCustomerRates(selectedCusCode)
      .catch((): CustomerRateMap => ({}))
      .then((rates) => {
        if (!cancelled) setLoadedRates({ cuscode: selectedCusCode, rates });
      });
    return () => {
      cancelled = true;
    };
  }, [selectedCusCode]);

  // Coming back to POS: refresh products, customers and device settings.
  // On failure keep what's on screen (don't wipe the customer list mid-sale).
  const refreshOnFocus = useCallback(async () => {
    await Promise.all([
      load(),
      listCustomers({ allBranches: true })
        .then(setCustomers)
        .catch(() => {}),
      getCachedSettings()
        .then(setDeviceSettings)
        .catch(() => {}),
      loadCustomerRates(selectedCusCode),
    ]);
  }, [load, loadCustomerRates, selectedCusCode]);
  useRefreshOnFocus(refreshOnFocus);

  function openCheckout() {
    setPayment(null);
    setPayLater(false);
    setMarkClosed(false);
    setTendered("");
    setSubmitError(null);
    setCheckoutOpen(true);
  }

  const TYPE_MAP: Record<Fulfillment, "WI" | "PU" | "DL"> = {
    walkin: "WI",
    pickup: "PU",
    delivery: "DL",
  };
  const PAY_MAP: Record<
    "cash" | "qr" | "gcash" | "charge",
    "CS" | "QR" | "GC" | "CH"
  > = {
    cash: "CS",
    qr: "QR",
    gcash: "GC",
    charge: "CH",
  };

  async function submitTransaction() {
    if (!canConfirm) return;
    if (!payLater && !payment) return;
    setSubmitting(true);
    setSubmitError(null);
    const snapshotLines = lines.map((l) => ({
      product: l.product,
      qty: l.qty,
      unit: unitPriceFor(l.product, mode, l.qty, customerRates),
    }));
    try {
      const canMarkClosed =
        canBackdate &&
        isBackdated &&
        (mode === "pickup" || mode === "delivery");
      const created = await createTransaction({
        stncode: deviceSettings?.branch_id ?? null,
        cuscode: customer?.cus_code ?? null,
        type: TYPE_MAP[mode],
        payoption: payLater ? null : payment ? PAY_MAP[payment] : null,
        paylater: payLater,
        date: canBackdate && isBackdated ? txnDate : null,
        closed: canMarkClosed && markClosed,
        lines: snapshotLines.map((l) => ({
          wr_code: l.product.wr_code,
          qty: l.qty,
          uprice: l.unit,
        })),
      });
      const snapshot: TxnSnapshot = {
        ref: created.wth_docno,
        at: new Date(),
        customer,
        mode,
        payment: payLater ? "charge" : payment,
        payLater,
        tendered: payLater
          ? 0
          : payment === "cash"
            ? tenderedNum
            : totals.subtotal,
        change: !payLater && payment === "cash" ? Math.max(0, change) : 0,
        lines: snapshotLines,
        subtotal: totals.subtotal,
        itemCount: totals.itemCount,
        txnDate: canBackdate && isBackdated ? txnDate : null,
      };
      setCompletedTxn(snapshot);
      void printSnapshot(snapshot);
    } catch (err) {
      setSubmitError(
        err instanceof ApiError ? err.message : "Could not save transaction.",
      );
    } finally {
      setSubmitting(false);
    }
  }

  // The sale is already saved; a print failure only shows a warning with a
  // retry, it never blocks the checkout.
  async function printSnapshot(snap: TxnSnapshot) {
    setPrintState("printing");
    setPrintError(null);
    try {
      await printReceipt({
        docno: snap.ref,
        printedAt: snap.at,
        txnDate: snap.txnDate,
        branchName: deviceSettings?.branch_name ?? null,
        cashier: user ? `${user.first_name} ${user.last_name}`.trim() : null,
        customerName: snap.customer?.cus_name ?? null,
        customerCode: snap.customer?.cus_code ?? null,
        customerAddress: snap.customer?.cus_address ?? null,
        mode: snap.mode,
        paymentLabel: paymentLabel(snap.payment, snap.payLater),
        payLater: snap.payLater,
        lines: snap.lines.map((l) => ({
          desc: l.product.wr_desc,
          qty: l.qty,
          unit: l.unit,
        })),
        total: snap.subtotal,
        tendered:
          !snap.payLater && snap.payment === "cash" ? snap.tendered : null,
        change: !snap.payLater && snap.payment === "cash" ? snap.change : null,
      });
      setPrintState("printed");
    } catch (err) {
      setPrintState("failed");
      setPrintError(err instanceof Error ? err.message : "Print failed.");
    }
  }

  function openQtyDialog(product: WaterProduct) {
    const existing = cart[cartKey(product)]?.qty;
    setQtyInput(existing ? String(existing) : "");
    setQtyProduct(product);
  }

  function pressQtyNumpad(key: string) {
    setQtyInput((prev) => {
      if (key === "⌫") return prev.slice(0, -1);
      if (key === "00") return prev === "" || prev === "0" ? "0" : prev + "00";
      if (prev === "0") return key;
      return prev + key;
    });
  }

  function confirmQty() {
    if (!qtyProduct) return;
    const qty = Math.max(0, Math.floor(Number(qtyInput) || 0));
    const key = cartKey(qtyProduct);
    setCart((prev) => {
      if (qty === 0) {
        const { [key]: _removed, ...rest } = prev;
        return rest;
      }
      return { ...prev, [key]: { product: qtyProduct, qty } };
    });
    setQtyProduct(null);
    setQtyInput("");
  }

  function pressNumpad(key: string) {
    setTendered((prev) => {
      if (key === "⌫") return prev.slice(0, -1);
      if (key === ".") {
        if (prev.includes(".")) return prev;
        return prev === "" ? "0." : prev + ".";
      }
      // guard: no leading zeros like 005
      if (prev === "0" && key !== ".") return key;
      // guard: max two decimals
      const dot = prev.indexOf(".");
      if (dot !== -1 && prev.length - dot > 2) return prev;
      return prev + key;
    });
  }

  const custSuggestions = useMemo(() => {
    const q = custQuery.trim().toLowerCase();
    if (!q) return [];
    return customers
      .filter((c) => {
        return (
          c.cus_name.toLowerCase().includes(q) ||
          c.cus_code.toLowerCase().includes(q) ||
          (c.cus_contactno ?? "").toLowerCase().includes(q)
        );
      })
      .slice(0, 6);
  }, [customers, custQuery]);

  async function handleRefresh() {
    setRefreshing(true);
    await load();
    setRefreshing(false);
  }

  function clearCart() {
    setCart({});
  }

  // Leaving POS discards the order in progress: empty the cart and reset the
  // checkout inputs so the next visit starts clean.
  useFocusEffect(
    useCallback(() => {
      return () => {
        setCart({});
        setQtyProduct(null);
        setQtyInput("");
        setCheckoutOpen(false);
        setPayment(null);
        setPayLater(false);
        setMarkClosed(false);
        setTendered("");
        setSubmitError(null);
      };
    }, []),
  );

  const lines = useMemo(() => Object.values(cart), [cart]);

  const sections = useMemo(() => {
    const groups = new Map<string, WaterProduct[]>();
    for (const p of products) {
      if (mode === "delivery" && p.wr_del_uprice === null) continue;
      const k = p.wr_conttype ?? "";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(p);
    }
    const ordered: Array<{ title: string; data: WaterProduct[] }> = [];
    for (const k of CONTTYPE_ORDER) {
      const g = groups.get(k);
      if (g && g.length > 0) {
        ordered.push({ title: conttypeLabel(k), data: g });
        groups.delete(k);
      }
    }
    for (const [k, g] of groups) {
      if (g.length > 0)
        ordered.push({ title: conttypeLabel(k || null), data: g });
    }
    return ordered;
  }, [products, mode]);

  const visibleSections = useMemo(
    () =>
      filter === null ? sections : sections.filter((s) => s.title === filter),
    [sections, filter],
  );

  const gridSections = useMemo(() => {
    return visibleSections.map((s) => {
      const rows: WaterProduct[][] = [];
      for (let i = 0; i < s.data.length; i += GRID_COLS) {
        rows.push(s.data.slice(i, i + GRID_COLS));
      }
      return { title: s.title, data: rows };
    });
  }, [visibleSections, GRID_COLS]);

  const totals = useMemo(() => {
    let subtotal = 0;
    let itemCount = 0;
    for (const line of lines) {
      subtotal +=
        unitPriceFor(line.product, mode, line.qty, customerRates) * line.qty;
      itemCount += line.qty;
    }
    return { subtotal, itemCount };
  }, [lines, mode, customerRates]);

  const tenderedNum = Number(tendered.replace(/,/g, "")) || 0;
  const change = tenderedNum - totals.subtotal;
  const needsCustomer = mode !== "walkin" || payLater;
  const canConfirm =
    lines.length > 0 &&
    ratesReady &&
    (!needsCustomer || customer !== null) &&
    (payLater
      ? true
      : payment !== null &&
        (payment !== "cash" || tenderedNum >= totals.subtotal));

  if (loading) {
    return (
      <View className="flex-1 items-center justify-center bg-brand-50">
        <ActivityIndicator />
      </View>
    );
  }

  return (
    <View className="flex-1 flex-row bg-brand-50">
      {/* Left: items table */}
      <View className="flex-1 border-r border-slate-200 bg-white">
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={{
            paddingHorizontal: 16,
            paddingVertical: 12,
            gap: 8,
            alignItems: "center",
          }}
          className="border-b border-slate-200 bg-white"
          style={{ flexGrow: 0 }}
        >
          <Pressable
            onPress={() => setFilter(null)}
            className={`h-9 justify-center rounded-full border px-4 ${
              filter === null
                ? "border-brand-600 bg-brand-600"
                : "border-slate-300 bg-white active:bg-slate-100"
            }`}
          >
            <Text
              className={`text-sm font-semibold ${
                filter === null ? "text-white" : "text-slate-700"
              }`}
            >
              All · {products.length}
            </Text>
          </Pressable>
          {sections.map((s) => {
            const active = filter === s.title;
            return (
              <Pressable
                key={s.title}
                onPress={() => setFilter(active ? null : s.title)}
                className={`h-9 justify-center rounded-full border px-4 ${
                  active
                    ? "border-brand-600 bg-brand-600"
                    : "border-slate-300 bg-white active:bg-slate-100"
                }`}
              >
                <Text
                  className={`text-sm font-semibold ${
                    active ? "text-white" : "text-slate-700"
                  }`}
                >
                  {s.title} · {s.data.length}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>

        <SectionList
          sections={gridSections}
          keyExtractor={(row, i) =>
            row.map((p) => `${p.wr_refno}-${p.wr_code}`).join("|") || `row-${i}`
          }
          stickySectionHeadersEnabled
          style={{ flex: 1 }}
          contentContainerStyle={{ paddingBottom: 12 }}
          renderSectionHeader={({ section }) => (
            <View className="border-b border-slate-200 bg-slate-100 px-3 py-1.5">
              <Text className="text-[10px] font-bold uppercase tracking-wide text-slate-600">
                {section.title}
              </Text>
            </View>
          )}
          refreshControl={
            <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
          }
          ListHeaderComponent={
            error ? (
              <View className="m-3 rounded-xl border border-red-200 bg-red-50 p-3">
                <Text className="text-sm text-red-700">{error}</Text>
              </View>
            ) : (
              <View />
            )
          }
          ListEmptyComponent={
            <View className="mt-16 items-center">
              <Ionicons name="water-outline" size={40} color="#94a3b8" />
              <Text className="mt-2 text-sm text-slate-500">
                No products available.
              </Text>
            </View>
          }
          renderItem={({ item: row }) => (
            <View className="flex-row px-1 py-1">
              {row.map((item) => {
                const unavailable =
                  mode === "delivery" && item.wr_del_uprice === null;
                const unit = Number(
                  unitPriceFor(item, mode, 1, customerRates),
                );
                const hasRate =
                  customerRateFor(item, mode, customerRates) !== null;
                const volUnit =
                  mode === "walkin"
                    ? item.wr_vol_pup_uprice
                    : item.wr_vol_del_uprice;
                const inCart = cart[cartKey(item)]?.qty ?? 0;
                return (
                  <View
                    key={`${item.wr_refno}-${item.wr_code}`}
                    style={{ width: cellWidthPct }}
                    className="px-1"
                  >
                    <Pressable
                      onPress={() => !unavailable && openQtyDialog(item)}
                      disabled={unavailable}
                      style={{ aspectRatio: 3 / 2 }}
                      className={`justify-between rounded-xl border p-3 ${
                        unavailable
                          ? "border-slate-200 bg-white opacity-50"
                          : inCart > 0
                            ? "border-brand-300 bg-brand-50 active:bg-brand-100"
                            : "border-slate-200 bg-white active:bg-slate-50"
                      }`}
                    >
                      <View>
                        <Text
                          className="text-base font-semibold text-slate-900"
                          numberOfLines={2}
                        >
                          {item.wr_desc}
                        </Text>
                        <Text
                          className="mt-0.5 text-sm text-slate-500"
                          numberOfLines={1}
                        >
                          {item.wr_code}
                        </Text>
                        {hasRate && !unavailable ? (
                          <Text
                            className="text-xs font-semibold text-emerald-700"
                            numberOfLines={1}
                          >
                            Customer rate
                          </Text>
                        ) : item.wr_vol_minqty &&
                          volUnit !== null &&
                          !unavailable ? (
                          <Text
                            className="text-xs text-slate-500"
                            numberOfLines={1}
                          >
                            {formatPeso(Number(volUnit))} at{" "}
                            {item.wr_vol_minqty}+
                          </Text>
                        ) : null}
                      </View>
                      <View className="flex-row items-center justify-between">
                        <Text className="text-base font-bold text-brand-700">
                          {unavailable ? "—" : formatPeso(unit)}
                        </Text>
                        {inCart > 0 ? (
                          <View className="rounded-full bg-brand-600 px-2 py-0.5">
                            <Text className="text-xs font-semibold text-white">
                              × {inCart}
                            </Text>
                          </View>
                        ) : (
                          <Ionicons
                            name="add-circle-outline"
                            size={20}
                            color="#94a3b8"
                          />
                        )}
                      </View>
                    </Pressable>
                  </View>
                );
              })}
              {Array.from({ length: GRID_COLS - row.length }).map((_, i) => (
                <View
                  key={`pad-${i}`}
                  style={{ width: cellWidthPct }}
                  className="px-1"
                />
              ))}
            </View>
          )}
        />
      </View>

      {/* Right: orders panel */}
      <View style={{ width: cartWidthPct }} className="bg-white">
        <PosDateTime />
        <View className="border-b border-slate-200 px-4 py-3">
          <Text className="text-xs font-semibold uppercase text-slate-500">
            Customer
          </Text>

          {customer ? (
            <View className="mt-2 rounded-xl border border-brand-200 bg-brand-50 p-3">
              <View className="flex-row items-start justify-between">
                <View className="flex-1 pr-2">
                  <Text
                    className="text-sm font-semibold text-slate-900"
                    numberOfLines={1}
                  >
                    {customer.cus_name}
                  </Text>
                  <Text
                    className="text-[11px] text-slate-500"
                    numberOfLines={1}
                  >
                    {customer.cus_code}
                    {customer.cus_contactno
                      ? ` · ${customer.cus_contactno}`
                      : ""}
                  </Text>
                </View>
                <Pressable
                  onPress={() => {
                    setCustomer(null);
                    setCustQuery("");
                  }}
                  hitSlop={8}
                >
                  <Text className="text-[11px] font-semibold text-brand-700">
                    Change
                  </Text>
                </Pressable>
              </View>
            </View>
          ) : (
            <>
              <View className="mt-2 flex-row items-center rounded-xl border border-slate-200 bg-slate-50 px-3">
                <Ionicons name="search" size={16} color="#94a3b8" />
                <CustomTextInput
                  value={custQuery}
                  onChangeText={setCustQuery}
                  placeholder="Search by name, code, or contact"
                  autoCapitalize="none"
                  autoCorrect={false}
                  className="ml-2 flex-1 py-2 text-sm text-slate-900"
                />
                {custQuery ? (
                  <Pressable onPress={() => setCustQuery("")} hitSlop={8}>
                    <Ionicons name="close-circle" size={16} color="#94a3b8" />
                  </Pressable>
                ) : null}
              </View>

              {custQuery.trim() !== "" ? (
                <View className="mt-2 overflow-hidden rounded-xl border border-slate-200 bg-white">
                  {custSuggestions.length === 0 ? (
                    <Text className="px-3 pt-3 text-xs text-slate-500">
                      No matches.
                    </Text>
                  ) : (
                    custSuggestions.map((c, i) => (
                      <Pressable
                        key={c.cus_refno}
                        onPress={() => {
                          setCustomer(c);
                          setCustQuery("");
                        }}
                        className={`px-3 py-2 active:bg-brand-50 ${
                          i > 0 ? "border-t border-slate-100" : ""
                        }`}
                      >
                        <Text
                          className="text-sm font-medium text-slate-900"
                          numberOfLines={1}
                        >
                          {c.cus_name}
                        </Text>
                        <Text
                          className="text-[11px] text-slate-500"
                          numberOfLines={1}
                        >
                          {c.cus_code}
                          {c.cus_contactno ? ` · ${c.cus_contactno}` : ""}
                        </Text>
                      </Pressable>
                    ))
                  )}
                  {canCreateCustomer && custSuggestions.length <= 1 ? (
                    <Pressable
                      onPress={() => setCustFormOpen(true)}
                      className={`m-3 flex-row items-center justify-center rounded-lg bg-brand-600 px-3 py-2 active:bg-brand-700 ${
                        custSuggestions.length === 0 ? "mt-2" : ""
                      }`}
                    >
                      <Ionicons name="person-add" size={14} color="#ffffff" />
                      <Text className="ml-2 text-xs font-semibold text-white">
                        Add "{custQuery.trim()}"
                      </Text>
                    </Pressable>
                  ) : null}
                </View>
              ) : null}
            </>
          )}
        </View>

        <View className="border-b border-slate-200 px-4 py-3">
          <View className="flex-row items-center justify-between">
            <Text className="text-xs font-semibold uppercase text-slate-500">
              Order
            </Text>
            <Pressable
              onPress={() => setPrinterSetupOpen(true)}
              hitSlop={8}
              className="flex-row items-center"
            >
              <Ionicons name="print-outline" size={14} color="#475569" />
              <Text className="ml-1 text-[11px] font-semibold text-slate-600">
                Printer
              </Text>
            </Pressable>
          </View>
          <View className="mt-2 flex-row rounded-xl bg-slate-100 p-1">
            {(
              [
                { key: "walkin", label: "Walk-in" },
                { key: "pickup", label: "Pickup" },
                { key: "delivery", label: "Delivery" },
              ] as const
            ).map((opt) => {
              const active = mode === opt.key;
              return (
                <Pressable
                  key={opt.key}
                  onPress={() => setMode(opt.key)}
                  className={`flex-1 items-center rounded-lg py-2 ${
                    active ? "bg-white shadow-sm" : ""
                  }`}
                >
                  <Text
                    className={`text-xs font-semibold ${
                      active ? "text-brand-700" : "text-slate-600"
                    }`}
                  >
                    {opt.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {lines.length === 0 ? (
          <View className="flex-1 items-center justify-center px-6">
            <Ionicons name="cart-outline" size={40} color="#cbd5e1" />
            <Text className="mt-2 text-sm text-slate-500">Cart is empty</Text>
            <Text className="mt-0.5 text-center text-[10px] text-slate-400">
              Tap an item on the left to add it here.
            </Text>
          </View>
        ) : (
          <>
            <View className="flex-row items-center justify-between px-4 pt-3">
              <Text className="text-xs font-medium text-slate-600">
                {totals.itemCount} item{totals.itemCount === 1 ? "" : "s"}
              </Text>
              <Pressable onPress={clearCart} hitSlop={8}>
                <Text className="text-[10px] font-semibold text-red-600">
                  Clear
                </Text>
              </Pressable>
            </View>

            <ScrollView
              className="flex-1"
              contentContainerStyle={{ padding: 12 }}
              keyboardShouldPersistTaps="handled"
            >
              {lines.map((line) => {
                const key = cartKey(line.product);
                const unit = unitPriceFor(
                  line.product,
                  mode,
                  line.qty,
                  customerRates,
                );
                const lineTotal = unit * line.qty;
                const hasRate =
                  customerRateFor(line.product, mode, customerRates) !== null;
                // What this line would cost without the customer's rate.
                const regularUnit = unitPriceFor(line.product, mode, line.qty);
                const volActive =
                  !hasRate &&
                  line.product.wr_vol_minqty !== null &&
                  line.qty >= line.product.wr_vol_minqty;
                return (
                  <View
                    key={key}
                    className="mb-2 flex-row items-stretch rounded-xl border border-slate-100 bg-slate-50"
                  >
                    <Pressable
                      onPress={() => openQtyDialog(line.product)}
                      className="flex-1 p-3 active:bg-brand-50"
                    >
                      <Text
                        className="text-base font-semibold text-slate-900"
                        numberOfLines={2}
                      >
                        {line.product.wr_desc}
                      </Text>
                      {hasRate ? (
                        <View className="mt-1 flex-row flex-wrap items-center gap-1.5">
                          <View className="rounded bg-emerald-100 px-1.5 py-0.5">
                            <Text className="text-[10px] font-semibold uppercase tracking-wide text-emerald-700">
                              Customer rate
                            </Text>
                          </View>
                          <Text className="text-xs font-semibold text-emerald-700">
                            {formatPeso(unit)} ea
                          </Text>
                          {regularUnit !== unit ? (
                            <Text className="text-xs text-slate-400 line-through">
                              {formatPeso(regularUnit)}
                            </Text>
                          ) : null}
                        </View>
                      ) : (
                        <Text className="mt-0.5 text-xs text-slate-500">
                          {formatPeso(unit)} ea{volActive ? " · vol" : ""}
                        </Text>
                      )}
                      <View className="mt-2 flex-row items-center justify-between">
                        <View className="rounded-full bg-brand-600 px-2.5 py-1">
                          <Text className="text-sm font-semibold text-white">
                            × {line.qty}
                          </Text>
                        </View>
                        <Text className="text-base font-bold text-slate-900">
                          {formatPeso(lineTotal)}
                        </Text>
                      </View>
                    </Pressable>
                    <Pressable
                      onPress={() =>
                        setCart((prev) => {
                          const { [key]: _removed, ...rest } = prev;
                          return rest;
                        })
                      }
                      hitSlop={4}
                      className="w-9 items-center justify-center rounded-r-xl border-l border-slate-100 active:bg-red-50"
                    >
                      <Ionicons name="close" size={16} color="#475569" />
                    </Pressable>
                  </View>
                );
              })}
            </ScrollView>

            <View className="border-t border-slate-200 px-4 pb-4 pt-3">
              <View className="flex-row items-center justify-between">
                <Text className="text-sm font-medium text-slate-600">
                  Total
                </Text>
                <Text className="text-xl font-bold text-slate-900">
                  {formatPeso(totals.subtotal)}
                </Text>
              </View>

              <Pressable
                onPress={openCheckout}
                className="mt-3 rounded-xl bg-brand-600 px-4 py-3 active:bg-brand-700"
              >
                <Text className="text-center text-base font-semibold text-white">
                  Checkout
                </Text>
              </Pressable>
            </View>
          </>
        )}
      </View>

      <PrinterSetupModal
        visible={printerSetupOpen}
        onClose={() => {
          setPrinterSetupOpen(false);
          // Return to the receipt so it can be reprinted after setup.
          if (completedTxn) setCheckoutOpen(true);
        }}
      />

      <CustomerFormModal
        visible={custFormOpen}
        customer={null}
        initialName={custQuery.trim()}
        onClose={() => setCustFormOpen(false)}
        onSaved={(saved) => {
          setCustomers((prev) => [saved, ...prev]);
          setCustomer(saved);
          setCustQuery("");
          setCustFormOpen(false);
        }}
      />

      <Modal
        visible={checkoutOpen}
        transparent
        animationType="none"
        onRequestClose={() => setCheckoutOpen(false)}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-xl rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-bold text-slate-900">
                {completedTxn ? "Order complete" : "Checkout"}
              </Text>
              <Pressable
                onPress={() => {
                  const wasCompleted = completedTxn !== null;
                  if (wasCompleted) {
                    setCompletedTxn(null);
                    clearCart();
                    setCustomer(null);
                  }
                  setCheckoutOpen(false);
                  if (wasCompleted) {
                    router.push("/transaction");
                  }
                }}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-100"
              >
                <Ionicons name="close" size={20} color="#475569" />
              </Pressable>
            </View>

            {completedTxn ? null : (
              <>
                <View className="mt-4 items-center">
                  <Text className="text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                    Amount due
                  </Text>
                  <Text className="mt-0.5 text-3xl font-extrabold text-slate-900">
                    {formatPeso(totals.subtotal)}
                  </Text>
                  <Text className="text-[11px] text-slate-500">
                    {totals.itemCount} item{totals.itemCount === 1 ? "" : "s"} ·{" "}
                    {mode === "walkin"
                      ? "Walk-in"
                      : mode === "pickup"
                        ? "Pickup"
                        : "Delivery"}
                    {customer ? ` · ${customer.cus_name}` : ""}
                  </Text>
                </View>

                {needsCustomer && !customer ? (
                  <View className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
                    <Text className="text-xs font-semibold uppercase tracking-wide text-amber-700">
                      Customer required
                    </Text>
                    <Text className="mt-0.5 text-[11px] text-amber-800">
                      {payLater
                        ? "Select a customer to charge this order to."
                        : mode === "pickup"
                          ? "Select a customer before confirming a pickup."
                          : "Select a customer before confirming a delivery."}
                    </Text>
                  </View>
                ) : null}

                <View className="mt-4 gap-2">
                  <View className="flex-row gap-2">
                    <Pressable
                      onPress={() => {
                        setPayLater((v) => {
                          const next = !v;
                          if (next) setPayment(null);
                          return next;
                        });
                      }}
                      className={`flex-1 flex-row items-center justify-between rounded-xl border px-3 py-2 ${
                        payLater
                          ? "border-amber-300 bg-amber-50"
                          : "border-slate-200 bg-white active:bg-slate-50"
                      }`}
                    >
                      <Text
                        className={`text-sm font-semibold ${
                          payLater ? "text-amber-800" : "text-slate-800"
                        }`}
                        numberOfLines={1}
                      >
                        Pay Later
                      </Text>
                      <View
                        className={`h-6 w-11 justify-center rounded-full px-0.5 ${
                          payLater ? "bg-amber-500" : "bg-slate-300"
                        }`}
                      >
                        <View
                          className={`h-5 w-5 rounded-full bg-white ${
                            payLater ? "self-end" : "self-start"
                          }`}
                        />
                      </View>
                    </Pressable>

                    {canBackdate &&
                    isBackdated &&
                    (mode === "pickup" || mode === "delivery") ? (
                      <Pressable
                        onPress={() => setMarkClosed((v) => !v)}
                        className={`flex-1 flex-row items-center justify-between rounded-xl border px-3 py-2 ${
                          markClosed
                            ? "border-emerald-300 bg-emerald-50"
                            : "border-slate-200 bg-white active:bg-slate-50"
                        }`}
                      >
                        <Text
                          className={`text-sm font-semibold ${
                            markClosed ? "text-emerald-800" : "text-slate-800"
                          }`}
                          numberOfLines={1}
                        >
                          Already{" "}
                          {mode === "pickup" ? "picked up" : "delivered"}
                        </Text>
                        <View
                          className={`h-6 w-11 justify-center rounded-full px-0.5 ${
                            markClosed ? "bg-emerald-500" : "bg-slate-300"
                          }`}
                        >
                          <View
                            className={`h-5 w-5 rounded-full bg-white ${
                              markClosed ? "self-end" : "self-start"
                            }`}
                          />
                        </View>
                      </Pressable>
                    ) : null}
                  </View>

                  {isBackdated ? (
                    <View className="w-full flex-row items-center gap-2 rounded-xl border border-amber-300 bg-amber-50 px-3 py-2">
                      <Ionicons
                        name="calendar-outline"
                        size={14}
                        color="#b45309"
                      />
                      <Text className="flex-1 text-sm font-semibold text-amber-800">
                        Back-dated · {formatDate(txnDate)}
                      </Text>
                    </View>
                  ) : null}
                </View>

                {!payLater ? (
                  <Text className="mb-1 mt-4 text-sm font-medium text-slate-700">
                    Payment method
                  </Text>
                ) : null}
                {!payLater ? (
                  <View className="flex-row rounded-xl bg-slate-100 p-1">
                    <Pressable
                      onPress={() => setPayment("cash")}
                      className={`flex-1 items-center rounded-lg py-2 ${
                        payment === "cash" ? "bg-white" : ""
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          payment === "cash"
                            ? "text-brand-700"
                            : "text-slate-600"
                        }`}
                      >
                        Cash
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setPayment("qr")}
                      className={`flex-1 items-center rounded-lg py-2 ${
                        payment === "qr" ? "bg-white" : ""
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          payment === "qr" ? "text-brand-700" : "text-slate-600"
                        }`}
                      >
                        QR.PH
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setPayment("gcash")}
                      className={`flex-1 items-center rounded-lg py-2 ${
                        payment === "gcash" ? "bg-white" : ""
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          payment === "gcash"
                            ? "text-brand-700"
                            : "text-slate-600"
                        }`}
                      >
                        GCash
                      </Text>
                    </Pressable>
                    <Pressable
                      onPress={() => setPayment("charge")}
                      className={`flex-1 items-center rounded-lg py-2 ${
                        payment === "charge" ? "bg-white" : ""
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          payment === "charge"
                            ? "text-brand-700"
                            : "text-slate-600"
                        }`}
                      >
                        Charge
                      </Text>
                    </Pressable>
                  </View>
                ) : null}

                {!payLater && payment === "cash" ? (
                  <View className="mt-4 flex-row gap-3">
                    <View className="flex-1">
                      <Text className="mb-1 text-sm font-medium text-slate-700">
                        Amount tendered
                      </Text>
                      <View className="flex-row items-center rounded-xl border border-slate-200 bg-slate-50 px-3">
                        <Text className="mr-2 text-base text-slate-500">₱</Text>
                        <TextInput
                          value={tendered}
                          editable={false}
                          showSoftInputOnFocus={false}
                          placeholder="0.00"
                          className="flex-1 py-2.5 text-base text-slate-900"
                        />
                        {tendered ? (
                          <Pressable
                            onPress={() => setTendered("")}
                            hitSlop={8}
                          >
                            <Ionicons
                              name="close-circle"
                              size={16}
                              color="#94a3b8"
                            />
                          </Pressable>
                        ) : null}
                      </View>

                      <Pressable
                        onPress={() => setTendered(String(totals.subtotal))}
                        className="mt-2 rounded-lg border border-slate-200 bg-white py-2 active:bg-slate-50"
                      >
                        <Text className="text-center text-xs font-semibold text-slate-700">
                          Exact ({formatPeso(totals.subtotal)})
                        </Text>
                      </Pressable>

                      <View className="mt-3 rounded-xl bg-brand-50 px-3 py-2">
                        <Text className="text-xs font-semibold uppercase tracking-wide text-brand-700">
                          Change
                        </Text>
                        <Text
                          className={`text-2xl font-bold ${
                            change < 0 ? "text-red-600" : "text-slate-900"
                          }`}
                        >
                          {formatPeso(Math.max(0, change))}
                        </Text>
                        {change < 0 && tendered !== "" ? (
                          <Text className="text-[11px] text-red-600">
                            Short by {formatPeso(Math.abs(change))}.
                          </Text>
                        ) : null}
                      </View>
                    </View>

                    <View className="w-64">
                      <Text className="mb-1 text-sm font-medium text-slate-700">
                        Numpad
                      </Text>
                      <View className="flex-row flex-wrap gap-1.5">
                        {[
                          "1",
                          "2",
                          "3",
                          "4",
                          "5",
                          "6",
                          "7",
                          "8",
                          "9",
                          ".",
                          "0",
                          "⌫",
                        ].map((k) => (
                          <Pressable
                            key={k}
                            onPress={() => pressNumpad(k)}
                            className={`h-14 w-[30%] items-center justify-center rounded-lg border border-slate-200 ${
                              k === "⌫"
                                ? "bg-slate-100 active:bg-slate-200"
                                : "bg-white active:bg-slate-50"
                            }`}
                          >
                            <Text
                              className={`text-lg font-semibold ${
                                k === "⌫" ? "text-slate-600" : "text-slate-900"
                              }`}
                            >
                              {k}
                            </Text>
                          </Pressable>
                        ))}
                      </View>
                    </View>
                  </View>
                ) : null}

                {submitError ? (
                  <View className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3">
                    <Text className="text-sm text-red-700">{submitError}</Text>
                  </View>
                ) : null}

                <View className="mt-5 flex-row gap-3">
                  <Pressable
                    onPress={() => setCheckoutOpen(false)}
                    className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 active:bg-slate-50"
                  >
                    <Text className="text-center text-sm font-semibold text-slate-700">
                      Back
                    </Text>
                  </Pressable>
                  <Pressable
                    disabled={!canConfirm || submitting}
                    onPress={() => {
                      void submitTransaction();
                    }}
                    className={`flex-1 rounded-xl px-4 py-3 ${
                      canConfirm && !submitting
                        ? "bg-brand-600 active:bg-brand-700"
                        : "bg-brand-500/50"
                    }`}
                  >
                    {submitting ? (
                      <ActivityIndicator color="#ffffff" />
                    ) : (
                      <Text className="text-center text-sm font-semibold text-white">
                        Confirm
                      </Text>
                    )}
                  </Pressable>
                </View>
              </>
            )}

            {completedTxn ? (
              <>
                <View className="mt-3 items-center">
                  <View
                    className={`h-14 w-14 items-center justify-center rounded-full ${
                      completedTxn.payLater ? "bg-amber-100" : "bg-emerald-100"
                    }`}
                  >
                    <Ionicons
                      name={
                        completedTxn.payLater ? "time-outline" : "checkmark"
                      }
                      size={32}
                      color={completedTxn.payLater ? "#b45309" : "#059669"}
                    />
                  </View>
                  <Text
                    className={`mt-2 text-sm font-semibold ${
                      completedTxn.payLater
                        ? "text-amber-700"
                        : "text-emerald-700"
                    }`}
                  >
                    {completedTxn.payLater
                      ? "Charged to account"
                      : "Payment received"}
                  </Text>
                  <Text className="text-[11px] text-slate-500">
                    {completedTxn.ref}
                  </Text>
                </View>

                <View className="mt-3 rounded-xl border border-dashed border-slate-300 bg-slate-50 p-4">
                  <View className="items-center">
                    <Text className="text-base font-bold uppercase tracking-wide text-slate-900">
                      Clean & Go
                    </Text>
                    <Text className="text-[10px] uppercase tracking-wider text-slate-500">
                      Water Refilling Station
                    </Text>
                    <Text className="mt-1 text-[11px] text-slate-500">
                      {completedTxn.at.toLocaleString()}
                    </Text>
                  </View>

                  <View className="my-3 border-t border-dashed border-slate-300" />

                  <Text className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                    Customer
                  </Text>
                  {completedTxn.customer ? (
                    <>
                      <Text
                        className="mt-0.5 text-sm font-semibold text-slate-900"
                        numberOfLines={1}
                      >
                        {completedTxn.customer.cus_name}
                      </Text>
                      <Text
                        className="text-[11px] text-slate-500"
                        numberOfLines={1}
                      >
                        {completedTxn.customer.cus_code}
                        {completedTxn.customer.cus_contactno
                          ? ` · ${completedTxn.customer.cus_contactno}`
                          : ""}
                      </Text>
                    </>
                  ) : (
                    <Text className="mt-0.5 text-sm italic text-slate-400">
                      No customer selected
                    </Text>
                  )}
                  <View className="mt-1.5 flex-row justify-between">
                    <Text className="text-[11px] text-slate-500">Mode</Text>
                    <Text className="text-[11px] font-semibold text-slate-800">
                      {completedTxn.mode === "walkin"
                        ? "Walk-in"
                        : completedTxn.mode === "pickup"
                          ? "Pickup"
                          : "Delivery"}
                    </Text>
                  </View>

                  <View className="my-3 border-t border-dashed border-slate-300" />

                  <ScrollView
                    style={{ maxHeight: 180 }}
                    keyboardShouldPersistTaps="handled"
                  >
                    {completedTxn.lines.map((l) => (
                      <View
                        key={`${l.product.wr_refno}-${l.product.wr_code}`}
                        className="flex-row py-1"
                      >
                        <View className="flex-1 pr-2">
                          <Text
                            className="text-sm text-slate-900"
                            numberOfLines={1}
                          >
                            {l.product.wr_desc}
                          </Text>
                          <Text className="text-[11px] text-slate-500">
                            {l.qty} × {formatPeso(l.unit)}
                          </Text>
                        </View>
                        <Text className="text-sm font-semibold text-slate-900">
                          {formatPeso(l.unit * l.qty)}
                        </Text>
                      </View>
                    ))}
                  </ScrollView>

                  <View className="my-3 border-t border-dashed border-slate-300" />

                  <View className="flex-row justify-between">
                    <Text className="text-xs font-medium uppercase tracking-wide text-slate-600">
                      Total
                    </Text>
                    <Text className="text-xl font-bold text-slate-900">
                      {formatPeso(completedTxn.subtotal)}
                    </Text>
                  </View>
                  <View className="mt-1 flex-row justify-between">
                    <Text className="text-[11px] text-slate-500">Payment</Text>
                    <Text className="text-[11px] font-semibold text-slate-800">
                      {paymentLabel(completedTxn.payment, completedTxn.payLater)}
                    </Text>
                  </View>
                  {completedTxn.payLater ? (
                    <View className="mt-0.5 flex-row justify-between">
                      <Text className="text-[11px] text-slate-500">
                        Balance due
                      </Text>
                      <Text className="text-[11px] font-semibold text-amber-700">
                        {formatPeso(completedTxn.subtotal)}
                      </Text>
                    </View>
                  ) : null}
                  {!completedTxn.payLater && completedTxn.payment === "cash" ? (
                    <>
                      <View className="mt-0.5 flex-row justify-between">
                        <Text className="text-[11px] text-slate-500">
                          Tendered
                        </Text>
                        <Text className="text-[11px] font-semibold text-slate-800">
                          {formatPeso(completedTxn.tendered)}
                        </Text>
                      </View>
                      <View className="mt-0.5 flex-row justify-between">
                        <Text className="text-[11px] text-slate-500">
                          Change
                        </Text>
                        <Text className="text-[11px] font-semibold text-slate-800">
                          {formatPeso(completedTxn.change)}
                        </Text>
                      </View>
                    </>
                  ) : null}
                </View>

                <View
                  className={`mt-3 flex-row items-center rounded-xl border px-3 py-2 ${
                    printState === "failed"
                      ? "border-red-200 bg-red-50"
                      : "border-slate-200 bg-white"
                  }`}
                >
                  {printState === "printing" ? (
                    <ActivityIndicator size="small" color="#475569" />
                  ) : (
                    <Ionicons
                      name={
                        printState === "failed"
                          ? "alert-circle-outline"
                          : "print-outline"
                      }
                      size={18}
                      color={printState === "failed" ? "#dc2626" : "#475569"}
                    />
                  )}
                  <Text
                    className={`ml-2 flex-1 text-xs ${
                      printState === "failed" ? "text-red-700" : "text-slate-600"
                    }`}
                    numberOfLines={2}
                  >
                    {printState === "printing"
                      ? "Printing receipt…"
                      : printState === "printed"
                        ? "Receipt printed"
                        : printState === "failed"
                          ? `Receipt not printed: ${printError ?? "unknown error"}`
                          : "Receipt"}
                  </Text>
                  {printState === "failed" ? (
                    <Pressable
                      onPress={() => {
                        setCheckoutOpen(false);
                        setPrinterSetupOpen(true);
                      }}
                      className="ml-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 active:bg-slate-50"
                    >
                      <Text className="text-xs font-semibold text-slate-700">
                        Set up
                      </Text>
                    </Pressable>
                  ) : null}
                  <Pressable
                    disabled={printState === "printing"}
                    onPress={() => {
                      void printSnapshot(completedTxn);
                    }}
                    className="ml-2 rounded-lg border border-slate-200 bg-white px-3 py-1.5 active:bg-slate-50"
                  >
                    <Text className="text-xs font-semibold text-slate-700">
                      {printState === "failed" ? "Retry" : "Reprint"}
                    </Text>
                  </Pressable>
                </View>

                <Pressable
                  onPress={() => {
                    setCompletedTxn(null);
                    clearCart();
                    setCustomer(null);
                    setCheckoutOpen(false);
                  }}
                  className="mt-4 rounded-xl bg-brand-600 px-4 py-3 active:bg-brand-700"
                >
                  <Text className="text-center text-sm font-semibold text-white">
                    New order
                  </Text>
                </Pressable>
              </>
            ) : null}
          </View>
        </View>
      </Modal>

      <Modal
        visible={qtyProduct !== null}
        transparent
        animationType="none"
        onRequestClose={() => setQtyProduct(null)}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-sm rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-start justify-between">
              <View className="flex-1 pr-2">
                <Text
                  className="text-base font-bold text-slate-900"
                  numberOfLines={2}
                >
                  {qtyProduct?.wr_desc}
                </Text>
                <Text className="text-[11px] text-slate-500">
                  {qtyProduct?.wr_code}
                  {qtyProduct?.wr_conttype
                    ? ` · ${conttypeLabel(qtyProduct.wr_conttype)}`
                    : ""}
                </Text>
              </View>
              <Pressable
                onPress={() => setQtyProduct(null)}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-100"
              >
                <Ionicons name="close" size={20} color="#475569" />
              </Pressable>
            </View>

            {qtyProduct
              ? (() => {
                  const parsed = Math.max(0, Math.floor(Number(qtyInput) || 0));
                  const unit = unitPriceFor(
                    qtyProduct,
                    mode,
                    parsed || 1,
                    customerRates,
                  );
                  const lineTotal = unit * parsed;
                  const hasRate =
                    customerRateFor(qtyProduct, mode, customerRates) !== null;
                  const volActive =
                    !hasRate &&
                    qtyProduct.wr_vol_minqty !== null &&
                    parsed >= qtyProduct.wr_vol_minqty;
                  return (
                    <View className="mt-3 rounded-xl bg-slate-50 p-3">
                      <View className="flex-row items-end justify-between">
                        <View>
                          <Text className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                            Qty
                          </Text>
                          <Text className="text-3xl font-extrabold text-slate-900">
                            {qtyInput === "" ? "0" : qtyInput}
                          </Text>
                        </View>
                        <View className="items-end">
                          <Text className="text-[11px] text-slate-500">
                            {formatPeso(Number(unit))} ea
                            {hasRate ? " · rate" : volActive ? " · vol" : ""}
                          </Text>
                          <Text className="text-xl font-bold text-brand-700">
                            {formatPeso(lineTotal)}
                          </Text>
                        </View>
                      </View>
                    </View>
                  );
                })()
              : null}

            <View className="mt-3 flex-row flex-wrap gap-1.5">
              {[
                "1",
                "2",
                "3",
                "4",
                "5",
                "6",
                "7",
                "8",
                "9",
                "00",
                "0",
                "⌫",
              ].map((k) => (
                <Pressable
                  key={k}
                  onPress={() => pressQtyNumpad(k)}
                  className={`h-14 w-[32%] items-center justify-center rounded-lg border border-slate-200 ${
                    k === "⌫"
                      ? "bg-slate-100 active:bg-slate-200"
                      : "bg-white active:bg-slate-50"
                  }`}
                >
                  <Text
                    className={`text-xl font-semibold ${
                      k === "⌫" ? "text-slate-600" : "text-slate-900"
                    }`}
                  >
                    {k}
                  </Text>
                </Pressable>
              ))}
            </View>
            <View className="mt-4 flex-row gap-3">
              <Pressable
                onPress={() => setQtyProduct(null)}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 active:bg-slate-50"
              >
                <Text className="text-center text-sm font-semibold text-slate-700">
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={confirmQty}
                className="flex-1 rounded-xl bg-brand-600 px-4 py-3 active:bg-brand-700"
              >
                <Text className="text-center text-sm font-semibold text-white">
                  Set
                </Text>
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>
    </View>
  );
}
