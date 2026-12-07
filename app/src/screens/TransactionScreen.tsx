import { Ionicons } from "@expo/vector-icons";
import { router, useFocusEffect } from "expo-router";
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

import DatePickerModal from "@/components/DatePickerModal";
import { useAuth } from "@/context/AuthContext";
import { ApiError } from "@/lib/api";
import {
  formatDate,
  formatDateTime,
  monthStartISO,
  shiftISODays,
  todayISODate,
} from "@/lib/dates";
import { formatPeso, listWaterProducts, unitPriceFor } from "@/lib/products";
import { printShiftReport } from "@/lib/printer";
import type { ShiftReportItem, ShiftReportSection } from "@/lib/receipt";
import {
  closeTransaction,
  collectSalePayment,
  deleteTransaction,
  editTransaction,
  getTransaction,
  listTransactionDetailsInRange,
  listTransactions,
  type EditLineInput,
  type TxnDetail,
  type TxnHeader,
  type TxnWithDetails,
} from "@/lib/transaction";
import type { WaterProduct } from "@/types/product";
import {
  BALANCE_LABEL,
  COLS,
  PAY_LABEL,
  STATUS_LABEL,
  TYPE_LABEL,
  statusClasses,
} from "@/lib/txnDisplay";

type CloseLineRow = TxnDetail & { pickupInput: string };
type PresetKey = "today" | "7d" | "30d" | "month" | "all";

type EditLineRow = EditLineInput & { label: string };

export default function TransactionScreen() {
  const { hasModule } = useAuth();
  const canClose = hasModule("water.transaction.closed");
  const canCollect = hasModule("water.transaction.collect");
  const canBackdate = hasModule("water.transaction.backdate");
  const canEdit = hasModule("water.transaction.edit");
  const canDelete = hasModule("water.transaction.delete");
  const [rows, setRows] = useState<TxnHeader[]>([]);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [filter, setFilter] = useState<"ALL" | "WI" | "PU" | "DL">("ALL");
  const [search, setSearch] = useState("");
  const [scopeMode, setScopeMode] = useState<"range" | "all">("range");
  const [from, setFrom] = useState<string>(todayISODate());
  const [to, setTo] = useState<string>(todayISODate());
  const [rangePickerOpen, setRangePickerOpen] = useState(false);
  const [selected, setSelected] = useState<TxnWithDetails | null>(null);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [collectOpen, setCollectOpen] = useState(false);
  const [collectInput, setCollectInput] = useState("");
  const [collectPayOption, setCollectPayOption] = useState<
    "CS" | "QR" | "GC" | "CH" | null
  >(null);
  const [collectError, setCollectError] = useState<string | null>(null);
  const [collecting, setCollecting] = useState(false);
  const [closeOpen, setCloseOpen] = useState(false);
  const [closeMode, setCloseMode] = useState<"pickup" | "delivery">("pickup");
  const [closeLines, setCloseLines] = useState<CloseLineRow[]>([]);
  const [closeActiveSeqno, setCloseActiveSeqno] = useState<number | null>(null);
  const [closing, setClosing] = useState(false);
  const [closeError, setCloseError] = useState<string | null>(null);
  const [deleteConfirmOpen, setDeleteConfirmOpen] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState<string | null>(null);
  const [editOpen, setEditOpen] = useState(false);
  const [editType, setEditType] = useState<"WI" | "PU" | "DL">("WI");
  const [editPayoption, setEditPayoption] = useState<
    "CS" | "QR" | "GC" | "CH" | null
  >(null);
  const [editLines, setEditLines] = useState<EditLineRow[]>([]);
  const [editDate, setEditDate] = useState<string | null>(null);
  const [editDatePickerOpen, setEditDatePickerOpen] = useState(false);
  const [editing, setEditing] = useState(false);
  const [editError, setEditError] = useState<string | null>(null);
  const [productPickerOpen, setProductPickerOpen] = useState(false);
  const [printingReport, setPrintingReport] = useState(false);
  const [reportError, setReportError] = useState<string | null>(null);
  const [filtersOpen, setFiltersOpen] = useState(false);
  const [products, setProducts] = useState<WaterProduct[]>([]);
  const [productsLoading, setProductsLoading] = useState(false);

  function openCloseModal(mode: "pickup" | "delivery") {
    if (!selected) return;
    setCloseMode(mode);
    const lines: CloseLineRow[] = selected.details.map((d) => ({
      ...d,
      pickupInput: "",
    }));
    setCloseLines(lines);
    setCloseActiveSeqno(lines.length > 0 ? lines[0].wtd_seqno : null);
    setCloseError(null);
    setCloseOpen(true);
  }

  function pressCloseNumpad(key: string) {
    if (closeActiveSeqno === null) return;
    setCloseLines((prev) =>
      prev.map((l) => {
        if (l.wtd_seqno !== closeActiveSeqno) return l;
        let next = l.pickupInput;
        if (key === "⌫") next = next.slice(0, -1);
        else if (key === "00")
          next = next === "" || next === "0" ? "0" : next + "00";
        else if (next === "0") next = key;
        else next = next + key;
        return { ...l, pickupInput: next };
      }),
    );
  }

  async function submitClose() {
    if (!selected) return;
    const payload = closeLines.map((l) => ({
      seqno: l.wtd_seqno,
      qtypickup: l.pickupInput === "" ? null : Number(l.pickupInput),
    }));
    setClosing(true);
    setCloseError(null);
    try {
      const updatedHeader = await closeTransaction(
        selected.header.wth_docno,
        payload,
      );
      const refreshed = {
        ...selected.header,
        ...updatedHeader,
      };
      setSelected({ header: refreshed, details: selected.details });
      setRows((prev) =>
        prev.map((r) => (r.wth_docno === refreshed.wth_docno ? refreshed : r)),
      );
      setCloseOpen(false);
    } catch (err) {
      setCloseError(
        err instanceof ApiError
          ? err.message
          : `Could not ${closeMode === "pickup" ? "close pickup" : "mark as delivered"}.`,
      );
    } finally {
      setClosing(false);
    }
  }

  function openCollect() {
    if (!selected) return;
    setCollectInput(String(Number(selected.header.wth_balanceamt) || 0));
    setCollectPayOption(null);
    setCollectError(null);
    setCollectOpen(true);
  }

  function pressCollectNumpad(key: string) {
    if (collecting) return;
    setCollectError(null);
    setCollectInput((prev) => {
      if (key === "⌫") return prev.slice(0, -1);
      if (key === "00") return prev === "" || prev === "0" ? "0" : prev + "00";
      if (key === ".") {
        if (prev.includes(".")) return prev;
        return prev === "" ? "0." : prev + ".";
      }
      if (prev === "0") return key;
      return prev + key;
    });
  }

  async function submitCollect() {
    if (!selected) return;
    const tendered = Number(collectInput);
    const balance = Number(selected.header.wth_balanceamt) || 0;
    if (!Number.isFinite(tendered) || tendered <= 0) {
      setCollectError("Enter a positive amount.");
      return;
    }
    if (!collectPayOption) {
      setCollectError("Select a payment method.");
      return;
    }
    const toCollect = Math.min(tendered, balance);
    setCollecting(true);
    setCollectError(null);
    try {
      const updated = await collectSalePayment(
        selected.header.wth_docno,
        Number(toCollect.toFixed(2)),
        collectPayOption,
      );
      setSelected({ header: updated, details: selected.details });
      setRows((prev) =>
        prev.map((r) => (r.wth_docno === updated.wth_docno ? updated : r)),
      );
      setCollectOpen(false);
    } catch (err) {
      setCollectError(
        err instanceof ApiError ? err.message : "Could not record payment.",
      );
    } finally {
      setCollecting(false);
    }
  }

  async function ensureProductsLoaded() {
    if (products.length > 0 || productsLoading) return;
    setProductsLoading(true);
    try {
      const list = await listWaterProducts();
      setProducts(list);
    } catch {
      /* swallow — picker will show empty state */
    } finally {
      setProductsLoading(false);
    }
  }

  const priceFor = useCallback(
    (wr_code: string, qty: number, type: "WI" | "PU" | "DL"): number | null => {
      const p = products.find((x) => x.wr_code === wr_code);
      if (!p) return null;
      const mode =
        type === "DL" ? "delivery" : type === "PU" ? "pickup" : "walkin";
      return unitPriceFor(p, mode, qty);
    },
    [products],
  );

  const pickerProducts = useMemo(() => {
    if (editType !== "DL") return products;
    return products.filter((p) => p.wr_del_uprice !== null);
  }, [products, editType]);

  const pickerSections = useMemo(() => {
    const CONTTYPE_ORDER: Array<"G" | "B" | "L"> = ["G", "B", "L"];
    const CONTTYPE_LABEL: Record<string, string> = {
      G: "Gallon",
      B: "Bottle",
      L: "Pet Bottle",
    };
    const groups = new Map<string, WaterProduct[]>();
    for (const p of pickerProducts) {
      const k = p.wr_conttype ?? "";
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k)!.push(p);
    }
    const ordered: Array<{ title: string; data: WaterProduct[] }> = [];
    for (const k of CONTTYPE_ORDER) {
      const g = groups.get(k);
      if (g && g.length > 0) {
        ordered.push({ title: CONTTYPE_LABEL[k], data: g });
        groups.delete(k);
      }
    }
    for (const [k, g] of groups) {
      if (g.length > 0) {
        ordered.push({ title: CONTTYPE_LABEL[k] ?? k ?? "Other", data: g });
      }
    }
    return ordered;
  }, [pickerProducts]);

  function openEditModal() {
    if (!selected) return;
    const header = selected.header;
    setEditType(header.wth_type);
    setEditPayoption(
      header.wth_payoption === "CS" ||
        header.wth_payoption === "QR" ||
        header.wth_payoption === "GC" ||
        header.wth_payoption === "CH"
        ? header.wth_payoption
        : header.wth_payoption === "CR"
          ? "CH"
          : null,
    );
    setEditLines(
      selected.details.map((d) => ({
        wr_code: d.wtd_itemcode,
        qty: Number(d.wtd_qty) || 1,
        uprice: Number(d.wtd_uprice) || 0,
        label: d.wr_desc ?? d.wtd_itemcode,
      })),
    );
    setEditDate(header.wth_date ? String(header.wth_date).slice(0, 10) : null);
    setEditError(null);
    setEditOpen(true);
    void ensureProductsLoaded();
  }

  useEffect(() => {
    if (!editOpen || products.length === 0) return;
    setEditLines((prev) =>
      prev.map((l) => {
        const p = products.find((x) => x.wr_code === l.wr_code);
        // Hidden under DL (no delivery price) — keep its last known price so
        // it comes back correctly when the user switches away from delivery.
        if (editType === "DL" && p && p.wr_del_uprice === null) {
          return l;
        }
        const price = priceFor(l.wr_code, l.qty, editType);
        if (price === null) return l;
        return { ...l, uprice: price };
      }),
    );
  }, [editType, products, editOpen, priceFor]);

  function updateEditLine(index: number, patch: Partial<EditLineRow>) {
    setEditLines((prev) =>
      prev.map((l, i) => {
        if (i !== index) return l;
        const merged = { ...l, ...patch };
        if (patch.qty !== undefined) {
          const price = priceFor(merged.wr_code, merged.qty, editType);
          if (price !== null) merged.uprice = price;
        }
        return merged;
      }),
    );
  }

  function removeEditLine(index: number) {
    setEditLines((prev) => prev.filter((_, i) => i !== index));
  }

  function addEditLine(product: WaterProduct) {
    const price = priceFor(product.wr_code, 1, editType);
    setEditLines((prev) => [
      ...prev,
      {
        wr_code: product.wr_code,
        qty: 1,
        uprice: price ?? (Number(product.wr_pup_uprice) || 0),
        label: product.wr_desc,
      },
    ]);
    setProductPickerOpen(false);
  }

  const visibleEditLines = useMemo(() => {
    const result: Array<EditLineRow & { _idx: number }> = [];
    editLines.forEach((l, idx) => {
      if (editType === "DL") {
        const p = products.find((x) => x.wr_code === l.wr_code);
        if (p && p.wr_del_uprice === null) return;
      }
      result.push({ ...l, _idx: idx });
    });
    return result;
  }, [editLines, editType, products]);

  const editTotal = useMemo(
    () =>
      visibleEditLines.reduce(
        (sum, l) => sum + (Number(l.qty) || 0) * (Number(l.uprice) || 0),
        0,
      ),
    [visibleEditLines],
  );

  async function submitEdit() {
    if (!selected) return;
    if (visibleEditLines.length === 0) {
      setEditError("Add at least one item.");
      return;
    }
    for (const l of visibleEditLines) {
      if (!Number.isInteger(l.qty) || l.qty <= 0) {
        setEditError("Each line qty must be a positive integer.");
        return;
      }
      if (!Number.isFinite(l.uprice) || l.uprice < 0) {
        setEditError("Each line price must be a non-negative number.");
        return;
      }
    }
    setEditing(true);
    setEditError(null);
    try {
      const originalDate = selected.header.wth_date
        ? String(selected.header.wth_date).slice(0, 10)
        : null;
      const dateChanged =
        canBackdate && editDate && editDate !== originalDate
          ? editDate
          : undefined;
      const updated = await editTransaction(selected.header.wth_docno, {
        type: editType,
        payoption: editPayoption,
        ...(dateChanged ? { date: dateChanged } : {}),
        lines: visibleEditLines.map((l) => ({
          wr_code: l.wr_code,
          qty: l.qty,
          uprice: l.uprice,
        })),
      });
      setSelected(updated);
      setRows((prev) =>
        prev.map((r) =>
          r.wth_docno === updated.header.wth_docno ? updated.header : r,
        ),
      );
      setEditOpen(false);
    } catch (err) {
      setEditError(
        err instanceof ApiError ? err.message : "Could not save changes.",
      );
    } finally {
      setEditing(false);
    }
  }

  async function submitDelete() {
    if (!selected) return;
    setDeleting(true);
    setDeleteError(null);
    try {
      await deleteTransaction(selected.header.wth_docno);
      setRows((prev) =>
        prev.filter((r) => r.wth_docno !== selected.header.wth_docno),
      );
      setDeleteConfirmOpen(false);
      setSelected(null);
    } catch (err) {
      setDeleteError(
        err instanceof ApiError ? err.message : "Could not delete transaction.",
      );
    } finally {
      setDeleting(false);
    }
  }

  const load = useCallback(async () => {
    setError(null);
    try {
      setRows(await listTransactions());
    } catch (err) {
      setError(
        err instanceof ApiError ? err.message : "Could not load transactions.",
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

  const inRange = useCallback(
    (row: TxnHeader): boolean => {
      if (scopeMode === "all") return true;
      const today = todayISODate();
      // Default "Today" preset = live working list → filter by wth_datecreated
      // so entries created today surface regardless of their business date.
      // Any wider preset or custom range → filter by wth_date (business date).
      const useDateCreated = from === today && to === today;
      const iso = useDateCreated ? row.wth_datecreated : row.wth_date;
      if (!iso) return false;
      const d = String(iso).slice(0, 10);
      return d >= from && d <= to;
    },
    [scopeMode, from, to],
  );

  const rangedRows = useMemo(
    () => rows.filter((r) => inRange(r)),
    [rows, inRange],
  );

  const normalizedSearch = search.trim().toLowerCase();
  const matchesSearch = useCallback(
    (r: TxnHeader) => {
      if (!normalizedSearch) return true;
      const name = (r.customer_name ?? "").toLowerCase();
      const code = (r.wth_cuscode ?? "").toLowerCase();
      const doc = (r.wth_docno ?? "").toLowerCase();
      return (
        name.includes(normalizedSearch) ||
        code.includes(normalizedSearch) ||
        doc.includes(normalizedSearch)
      );
    },
    [normalizedSearch],
  );

  const totals = useMemo(() => {
    let count = 0;
    let cashSales = 0;
    let onlinePayment = 0;
    let pendingDelivery = 0;
    let accountReceivable = 0;
    for (const r of rangedRows) {
      if (filter !== "ALL" && r.wth_type !== filter) continue;
      if (!matchesSearch(r)) continue;
      count += 1;
      const amt = Number(r.wth_totalamt) || 0;
      const bal = Number(r.wth_balanceamt) || 0;
      const paid = r.wth_balancestatus === "PD";
      const unpaid = r.wth_balancestatus === "UP";
      const closed = r.wth_status === "C" || r.wth_status === "D";
      const pending = r.wth_status === "P";
      const pay = r.wth_payoption;
      if (closed && paid && pay === "CS") {
        cashSales += amt;
      } else if (
        closed &&
        paid &&
        (pay === "QR" || pay === "GC" || pay === "CR")
      ) {
        onlinePayment += amt;
      } else if (
        pending &&
        paid &&
        (pay === "CS" || pay === "QR" || pay === "GC" || pay === "CR")
      ) {
        pendingDelivery += amt;
      } else if (closed && unpaid) {
        accountReceivable += bal;
      }
    }
    const totalSales = cashSales + onlinePayment + pendingDelivery;
    return {
      count,
      cashSales,
      onlinePayment,
      pendingDelivery,
      accountReceivable,
      totalSales,
    };
  }, [rangedRows, filter, matchesSearch]);

  const visible = useMemo(
    () =>
      rangedRows.filter(
        (r) => (filter === "ALL" || r.wth_type === filter) && matchesSearch(r),
      ),
    [rangedRows, filter, matchesSearch],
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

  const filterSummary = useMemo(() => {
    const typeLabel = filter === "ALL" ? "All" : TYPE_LABEL[filter];
    const dateLabel =
      scopeMode === "all"
        ? "All time"
        : activePreset === "today"
          ? "Today"
          : activePreset === "7d"
            ? "7d"
            : activePreset === "30d"
              ? "30d"
              : activePreset === "month"
                ? "Month"
                : from === to
                  ? formatDate(from)
                  : `${formatDate(from)} — ${formatDate(to)}`;
    return `${typeLabel} · ${dateLabel}`;
  }, [filter, scopeMode, activePreset, from, to]);

  async function handlePrintShiftReport() {
    if (printingReport) return;
    setPrintingReport(true);
    setReportError(null);
    try {
      // Report covers exactly what the list shows: same date range, type
      // filter and search, with the same summary totals as the screen.
      const details =
        scopeMode === "all"
          ? await listTransactionDetailsInRange()
          : await listTransactionDetailsInRange(from, to);
      const byDocno = new Map(visible.map((r) => [r.wth_docno, r]));

      // Closed & paid orders go under their type; closed & unpaid only under
      // Account Receivable; every pending order under Pending.
      const SECTIONS = [
        { key: "DL", title: "DELIVERY - DL (CLOSED)" },
        { key: "WI", title: "WALK-IN - WI (CLOSED)" },
        { key: "PU", title: "PICKUP - PU (CLOSED)" },
        { key: "AR", title: "ACCOUNT RECEIVABLE (CLOSED)" },
        { key: "P", title: "PENDING (ALL)" },
      ] as const;
      type SectionKey = (typeof SECTIONS)[number]["key"];
      const sectionOf = (h: TxnHeader): SectionKey | null => {
        if (h.wth_status === "P") return "P";
        if (h.wth_status !== "C" && h.wth_status !== "D") return null;
        if (h.wth_balancestatus === "UP") return "AR";
        return h.wth_type;
      };

      const grouped = new Map<SectionKey, Map<string, ShiftReportItem>>(
        SECTIONS.map((s) => [s.key, new Map()]),
      );
      for (const d of details) {
        const header = byDocno.get(d.wtd_docno);
        if (!header) continue;
        const key = sectionOf(header);
        if (!key) continue;
        const items = grouped.get(key)!;
        const item = items.get(d.wtd_itemcode) ?? {
          desc: d.wr_desc ?? d.wtd_itemcode,
          code: d.wtd_itemcode,
          qty: 0,
          amount: 0,
        };
        item.qty += Number(d.wtd_qty) || 0;
        item.amount += Number(d.wtd_amount) || 0;
        items.set(d.wtd_itemcode, item);
      }
      const sections: ShiftReportSection[] = SECTIONS.map((s) => ({
        title: s.title,
        items: [...grouped.get(s.key)!.values()].sort((a, b) =>
          a.desc.localeCompare(b.desc),
        ),
      }));

      const dateLabel =
        scopeMode === "all"
          ? "All time"
          : from === to
            ? from
            : `${from} to ${to}`;
      const filterParts: string[] = [];
      if (filter !== "ALL") filterParts.push(TYPE_LABEL[filter]);
      if (normalizedSearch) filterParts.push(`"${search.trim()}"`);

      await printShiftReport({
        printedAt: new Date(),
        dateLabel,
        filterLabel: filterParts.length ? filterParts.join(", ") : null,
        branchName: null,
        cashier: null,
        sections,
        totals,
      });
    } catch (err) {
      setReportError(
        err instanceof Error ? err.message : "Could not print report.",
      );
    } finally {
      setPrintingReport(false);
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
        <View className="flex-row items-center justify-between gap-3">
          <View className="flex-1 flex-row items-center gap-3">
            <View className="max-w-md flex-1 flex-row items-center rounded-full border border-slate-300 bg-white px-3.5">
              <Ionicons name="search" size={16} color="#94a3b8" />
              <TextInput
                value={search}
                onChangeText={setSearch}
                placeholder="Search customer or doc #"
                placeholderTextColor="#94a3b8"
                className="ml-2 h-9 flex-1 text-sm text-slate-800"
              />
              {search ? (
                <Pressable onPress={() => setSearch("")} hitSlop={10}>
                  <Ionicons name="close-circle" size={18} color="#94a3b8" />
                </Pressable>
              ) : null}
            </View>
            <Pressable
              onPress={() => setFiltersOpen(true)}
              className="h-9 flex-row items-center gap-1.5 rounded-full border border-slate-300 bg-white px-3.5 active:bg-slate-100"
            >
              <Ionicons name="options-outline" size={16} color="#1858b8" />
              <Text className="text-sm font-semibold text-slate-700">
                {filterSummary}
              </Text>
            </Pressable>
          </View>
          <View className="flex-row items-center gap-3">
            <Pressable
              onPress={() => void handlePrintShiftReport()}
              disabled={printingReport}
              className={`h-9 flex-row items-center gap-1.5 rounded-full px-4 shadow-sm ${
                printingReport
                  ? "bg-emerald-500/60"
                  : "bg-emerald-600 active:bg-emerald-700"
              }`}
            >
              {printingReport ? (
                <ActivityIndicator size="small" color="#ffffff" />
              ) : (
                <Ionicons name="print-outline" size={16} color="#ffffff" />
              )}
              <Text className="text-sm font-semibold text-white">
                Shift Report
              </Text>
            </Pressable>
            <Pressable
              onPress={() => router.push("/pos")}
              className="h-9 flex-row items-center gap-1.5 rounded-full bg-brand-600 px-4 shadow-sm active:bg-brand-700"
            >
              <Ionicons name="add" size={16} color="#ffffff" />
              <Text className="text-sm font-semibold text-white">
                New Order
              </Text>
            </Pressable>
          </View>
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

      <FlatList
        data={visible}
        keyExtractor={(r) => r.wth_docno}
        refreshControl={
          <RefreshControl refreshing={refreshing} onRefresh={handleRefresh} />
        }
        ListHeaderComponent={
          error || reportError ? (
            <View className="m-3 rounded-xl border border-red-200 bg-red-50 p-3">
              <Text className="text-sm text-red-700">
                {error ?? reportError}
              </Text>
            </View>
          ) : (
            <View />
          )
        }
        ListEmptyComponent={
          <View className="mt-16 items-center">
            <Ionicons name="receipt-outline" size={40} color="#94a3b8" />
            <Text className="mt-2 text-sm text-slate-500">
              No transactions yet.
            </Text>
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

      <View className="border-t border-slate-200 bg-white px-4 py-3">
        <View className="flex-row items-baseline justify-end gap-3">
          <Text className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Cash Sales
          </Text>
          <Text className="min-w-[140px] text-right text-lg font-bold text-slate-900">
            {formatPeso(totals.cashSales)}
          </Text>
        </View>
        <View className="mt-1 flex-row items-baseline justify-end gap-3">
          <Text className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Online Payment
          </Text>
          <Text className="min-w-[140px] text-right text-lg font-bold text-slate-900">
            {formatPeso(totals.onlinePayment)}
          </Text>
        </View>
        <View className="mt-1 flex-row items-baseline justify-end gap-3">
          <Text className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            Pending Delivery
          </Text>
          <Text className="min-w-[140px] text-right text-lg font-bold text-slate-900">
            {formatPeso(totals.pendingDelivery)}
          </Text>
        </View>
        <View className="mt-1 flex-row items-baseline justify-end gap-3">
          <Text
            className={`text-sm font-semibold uppercase tracking-wide ${
              totals.accountReceivable > 0 ? "text-rose-600" : "text-slate-500"
            }`}
          >
            Account Receivable
          </Text>
          <Text
            className={`min-w-[140px] text-right text-lg font-bold ${
              totals.accountReceivable > 0 ? "text-rose-600" : "text-slate-400"
            }`}
          >
            {formatPeso(totals.accountReceivable)}
          </Text>
        </View>
        <View className="mt-1 flex-row items-baseline justify-end gap-3">
          <Text className="text-sm font-semibold uppercase tracking-wide text-emerald-600">
            Total Sales ({totals.count})
          </Text>
          <Text className="min-w-[140px] text-right text-lg font-bold text-emerald-600">
            {formatPeso(totals.totalSales)}
          </Text>
        </View>
      </View>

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
        visible={filtersOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setFiltersOpen(false)}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-md rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-bold text-slate-900">Filters</Text>
              <Pressable
                onPress={() => setFiltersOpen(false)}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-100"
              >
                <Ionicons name="close" size={20} color="#475569" />
              </Pressable>
            </View>

            <Text className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
              Type
            </Text>
            <View className="flex-row flex-wrap gap-2">
              {(["ALL", "WI", "PU", "DL"] as const).map((k) => {
                const active = filter === k;
                return (
                  <Pressable
                    key={k}
                    onPress={() => setFilter(k)}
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

            {canBackdate ? (
              <>
                <Text className="mb-2 mt-4 text-xs font-semibold uppercase tracking-wide text-slate-500">
                  Date
                </Text>
                <View className="flex-row flex-wrap gap-2">
                  {(
                    [
                      ["today", "Today"],
                      ["7d", "7d"],
                      ["30d", "30d"],
                      ["month", "Month"],
                      ["all", "All time"],
                    ] as const
                  ).map(([key, label]) => {
                    const active = activePreset === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => applyPreset(key)}
                        className={`rounded-full px-3 py-1.5 ${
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
                <Pressable
                  onPress={() => {
                    setFiltersOpen(false);
                    setRangePickerOpen(true);
                  }}
                  className="mt-3 flex-row items-center justify-center gap-2 rounded-xl bg-brand-50 px-3 py-2.5 active:bg-brand-100"
                >
                  <Ionicons name="calendar-outline" size={14} color="#1858b8" />
                  <Text className="text-xs font-semibold text-brand-700">
                    {scopeMode === "range" && activePreset === null
                      ? from === to
                        ? formatDate(from)
                        : `${formatDate(from)} — ${formatDate(to)}`
                      : "Custom range"}
                  </Text>
                </Pressable>
              </>
            ) : null}

            <Pressable
              onPress={() => setFiltersOpen(false)}
              className="mt-5 rounded-xl bg-brand-600 px-4 py-3 active:bg-brand-700"
            >
              <Text className="text-center text-sm font-semibold text-white">
                Done
              </Text>
            </Pressable>
          </View>
        </View>
      </Modal>

      <Modal
        visible={selected !== null}
        transparent
        animationType="none"
        onRequestClose={() => setSelected(null)}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-md rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-bold text-slate-900">
                Transaction
              </Text>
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
                            {d.wr_desc ?? d.wtd_itemcode}
                          </Text>
                          <Text
                            className="text-[11px] text-slate-600"
                            numberOfLines={1}
                          >
                            {d.wtd_itemcode}
                          </Text>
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

            {selected
              ? (() => {
                  const showClosePickup =
                    canClose &&
                    selected.header.wth_type === "PU" &&
                    selected.header.wth_status === "P";
                  const showCloseDelivery =
                    canClose &&
                    selected.header.wth_type === "DL" &&
                    selected.header.wth_status === "P";
                  const showCollect =
                    canCollect && selected.header.wth_balancestatus === "UP";
                  const showEdit = canEdit;
                  const showDelete = canDelete;
                  if (
                    !showClosePickup &&
                    !showCloseDelivery &&
                    !showCollect &&
                    !showEdit &&
                    !showDelete
                  ) {
                    return null;
                  }
                  return (
                    <View className="mt-4 gap-2">
                      {showClosePickup ? (
                        <Pressable
                          disabled={detailLoading}
                          onPress={() => openCloseModal("pickup")}
                          className="flex-row items-center justify-center gap-2 rounded-xl bg-emerald-600 px-4 py-2.5 active:bg-emerald-700"
                        >
                          <Ionicons
                            name="checkmark"
                            size={16}
                            color="#ffffff"
                          />
                          <Text className="text-sm font-semibold text-white">
                            Mark as Closed
                          </Text>
                        </Pressable>
                      ) : null}
                      {showCloseDelivery ? (
                        <Pressable
                          disabled={detailLoading}
                          onPress={() => openCloseModal("delivery")}
                          className="flex-row items-center justify-center gap-2 rounded-xl bg-sky-600 px-4 py-2.5 active:bg-sky-700"
                        >
                          <Ionicons name="car" size={16} color="#ffffff" />
                          <Text className="text-sm font-semibold text-white">
                            Mark as Delivered
                          </Text>
                        </Pressable>
                      ) : null}
                      {showCollect ? (
                        <Pressable
                          onPress={() => openCollect()}
                          className="flex-row items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 active:bg-amber-700"
                        >
                          <Ionicons name="cash" size={16} color="#ffffff" />
                          <Text className="text-sm font-semibold text-white">
                            Collect Payment
                          </Text>
                        </Pressable>
                      ) : null}
                      {showEdit || showDelete ? (
                        <View className="flex-row gap-2">
                          {showEdit ? (
                            <Pressable
                              disabled={detailLoading}
                              onPress={openEditModal}
                              className="flex-1 flex-row items-center justify-center gap-2 rounded-xl bg-slate-100 px-4 py-2.5 active:bg-slate-200"
                            >
                              <Ionicons
                                name="create-outline"
                                size={16}
                                color="#334155"
                              />
                              <Text className="text-sm font-semibold text-slate-700">
                                Edit
                              </Text>
                            </Pressable>
                          ) : null}
                          {showDelete ? (
                            <Pressable
                              onPress={() => {
                                setDeleteError(null);
                                setDeleteConfirmOpen(true);
                              }}
                              className="flex-1 flex-row items-center justify-center gap-2 rounded-xl bg-rose-50 px-4 py-2.5 active:bg-rose-100"
                            >
                              <Ionicons
                                name="trash-outline"
                                size={16}
                                color="#b91c1c"
                              />
                              <Text className="text-sm font-semibold text-rose-700">
                                Delete
                              </Text>
                            </Pressable>
                          ) : null}
                        </View>
                      ) : null}
                    </View>
                  );
                })()
              : null}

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

      <Modal
        visible={collectOpen}
        transparent
        animationType="fade"
        onRequestClose={() => (collecting ? undefined : setCollectOpen(false))}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-bold text-slate-900">
                Collect Payment
              </Text>
              <Pressable
                onPress={() => !collecting && setCollectOpen(false)}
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
                      Outstanding balance
                    </Text>
                    <Text className="text-2xl font-bold text-rose-700">
                      {formatPeso(Number(selected.header.wth_balanceamt) || 0)}
                    </Text>
                  </View>
                ) : null}

                <Text className="mb-1 mt-4 text-sm font-medium text-slate-700">
                  Payment method
                </Text>
                <View className="flex-row rounded-xl bg-slate-100 p-1">
                  {(
                    [
                      ["CS", "Cash"],
                      ["QR", "QR.PH"],
                      ["GC", "GCash"],
                      ["CH", "Charge"],
                    ] as const
                  ).map(([key, label]) => {
                    const active = collectPayOption === key;
                    return (
                      <Pressable
                        key={key}
                        onPress={() => setCollectPayOption(key)}
                        disabled={collecting}
                        className={`flex-1 items-center rounded-lg py-2 ${
                          active ? "bg-white" : ""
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

                <Text className="mb-1 mt-4 text-sm font-medium text-slate-700">
                  Cash tendered
                </Text>
                <View className="flex-row items-center rounded-xl border border-slate-200 bg-slate-50 px-3">
                  <Text className="mr-2 text-base text-slate-500">₱</Text>
                  <TextInput
                    value={collectInput}
                    onChangeText={(t) =>
                      setCollectInput(t.replace(/[^0-9.]/g, ""))
                    }
                    placeholder="0.00"
                    keyboardType="decimal-pad"
                    editable={!collecting}
                    className="flex-1 py-2.5 text-base text-slate-900"
                  />
                  {collectInput ? (
                    <Pressable
                      onPress={() => setCollectInput("")}
                      hitSlop={8}
                      disabled={collecting}
                    >
                      <Ionicons name="close-circle" size={16} color="#94a3b8" />
                    </Pressable>
                  ) : null}
                </View>

                {selected ? (
                  <Pressable
                    onPress={() =>
                      setCollectInput(
                        String(Number(selected.header.wth_balanceamt) || 0),
                      )
                    }
                    disabled={collecting}
                    className="mt-2 rounded-lg border border-slate-200 bg-white py-2 active:bg-slate-50"
                  >
                    <Text className="text-center text-xs font-semibold text-slate-700">
                      Full (
                      {formatPeso(Number(selected.header.wth_balanceamt) || 0)})
                    </Text>
                  </Pressable>
                ) : null}

                {selected
                  ? (() => {
                      const tendered = Number(collectInput) || 0;
                      const balance =
                        Number(selected.header.wth_balanceamt) || 0;
                      const change = Math.max(0, tendered - balance);
                      return (
                        <View className="mt-2 rounded-xl bg-emerald-50 px-3 py-2">
                          <Text className="text-[11px] font-semibold uppercase tracking-wide text-emerald-700">
                            Change
                          </Text>
                          <Text className="text-2xl font-bold text-emerald-700">
                            {formatPeso(change)}
                          </Text>
                        </View>
                      );
                    })()
                  : null}

                {collectError ? (
                  <View className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3">
                    <Text className="text-xs text-red-700">{collectError}</Text>
                  </View>
                ) : null}
              </View>

              <View className="flex-1">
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
                      onPress={() => pressCollectNumpad(k)}
                      disabled={collecting}
                      className={`h-14 w-[32%] items-center justify-center rounded-lg border border-slate-200 ${
                        k === "⌫"
                          ? "bg-slate-100 active:bg-slate-200"
                          : "bg-white active:bg-slate-50"
                      }`}
                    >
                      <Text className="text-lg font-semibold text-slate-900">
                        {k}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>

            <View className="mt-4 flex-row gap-3">
              <Pressable
                onPress={() => setCollectOpen(false)}
                disabled={collecting}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 active:bg-slate-50"
              >
                <Text className="text-center text-sm font-semibold text-slate-700">
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void submitCollect()}
                disabled={collecting}
                className={`flex-1 rounded-xl px-4 py-3 ${
                  collecting
                    ? "bg-amber-500/60"
                    : "bg-amber-600 active:bg-amber-700"
                }`}
              >
                {collecting ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text className="text-center text-sm font-semibold text-white">
                    Collect
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={closeOpen}
        transparent
        animationType="none"
        onRequestClose={() => (closing ? undefined : setCloseOpen(false))}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-start justify-between">
              <View className="flex-1 pr-2">
                <Text className="text-lg font-bold text-slate-900">
                  {closeMode === "pickup"
                    ? "Mark pickup closed"
                    : "Mark delivered"}
                </Text>
                {selected ? (
                  <>
                    {selected.header.customer_name ? (
                      <Text
                        className="text-xs font-semibold text-slate-700"
                        numberOfLines={1}
                      >
                        {selected.header.customer_name}
                      </Text>
                    ) : null}
                    <Text
                      className="text-[11px] text-slate-500"
                      numberOfLines={1}
                    >
                      #{selected.header.wth_docno}
                      {selected.header.wth_cuscode
                        ? ` · ${selected.header.wth_cuscode}`
                        : ""}
                    </Text>
                  </>
                ) : null}
              </View>
              <Pressable
                onPress={() => !closing && setCloseOpen(false)}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-100"
              >
                <Ionicons name="close" size={20} color="#475569" />
              </Pressable>
            </View>

            <View className="mt-4 flex-row gap-4">
              <View className="flex-1">
                <Text className="mb-1 text-sm font-medium text-slate-700">
                  Items · bottles returned
                </Text>
                <ScrollView style={{ maxHeight: 340 }}>
                  {closeLines.map((l) => {
                    const active = l.wtd_seqno === closeActiveSeqno;
                    return (
                      <Pressable
                        key={`${l.wtd_docno}-${l.wtd_seqno}`}
                        onPress={() => setCloseActiveSeqno(l.wtd_seqno)}
                        className={`mb-2 flex-row items-center rounded-lg border px-3 py-2 ${
                          active
                            ? "border-brand-500 bg-brand-50"
                            : "border-slate-200 bg-white"
                        }`}
                      >
                        <View className="flex-1 pr-2">
                          <Text
                            className="text-sm text-slate-900"
                            numberOfLines={1}
                          >
                            {l.wtd_itemcode}
                          </Text>
                          {l.wr_desc ? (
                            <Text
                              className="text-[11px] text-slate-600"
                              numberOfLines={1}
                            >
                              {l.wr_desc}
                            </Text>
                          ) : null}
                          <Text className="text-[11px] text-slate-500">
                            Ordered {l.wtd_qty}
                          </Text>
                        </View>
                        <Text
                          className={`min-w-[40px] text-right text-base font-semibold ${
                            l.pickupInput === ""
                              ? "text-slate-400"
                              : "text-slate-900"
                          }`}
                        >
                          {l.pickupInput === "" ? "0" : l.pickupInput}
                        </Text>
                      </Pressable>
                    );
                  })}
                </ScrollView>
              </View>

              <View className="flex-1">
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
                    "00",
                    "0",
                    "⌫",
                  ].map((k) => (
                    <Pressable
                      key={k}
                      onPress={() => pressCloseNumpad(k)}
                      disabled={closeActiveSeqno === null || closing}
                      className={`h-14 w-[32%] items-center justify-center rounded-lg border border-slate-200 ${
                        closeActiveSeqno === null
                          ? "bg-slate-50 opacity-40"
                          : k === "⌫"
                            ? "bg-slate-100 active:bg-slate-200"
                            : "bg-white active:bg-slate-50"
                      }`}
                    >
                      <Text className="text-lg font-semibold text-slate-900">
                        {k}
                      </Text>
                    </Pressable>
                  ))}
                </View>
              </View>
            </View>

            {closeError ? (
              <View className="mt-4 rounded-xl border border-red-200 bg-red-50 p-3">
                <Text className="text-sm text-red-700">{closeError}</Text>
              </View>
            ) : null}

            <View className="mt-5 flex-row gap-3">
              <Pressable
                onPress={() => setCloseOpen(false)}
                disabled={closing}
                className="flex-1 rounded-xl border border-slate-200 bg-white px-4 py-3 active:bg-slate-50"
              >
                <Text className="text-center text-sm font-semibold text-slate-700">
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void submitClose()}
                disabled={closing}
                className={`flex-1 rounded-xl px-4 py-3 ${
                  closing
                    ? "bg-brand-500/50"
                    : closeMode === "pickup"
                      ? "bg-emerald-600 active:bg-emerald-700"
                      : "bg-sky-600 active:bg-sky-700"
                }`}
              >
                {closing ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text className="text-center text-sm font-semibold text-white">
                    {closeMode === "pickup"
                      ? "Confirm pickup"
                      : "Confirm delivery"}
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={deleteConfirmOpen}
        transparent
        animationType="fade"
        onRequestClose={() =>
          deleting ? undefined : setDeleteConfirmOpen(false)
        }
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-sm rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-center gap-3">
              <View className="h-10 w-10 items-center justify-center rounded-full bg-rose-100">
                <Ionicons name="trash" size={18} color="#b91c1c" />
              </View>
              <Text className="text-lg font-bold text-slate-900">
                Delete transaction?
              </Text>
            </View>
            <Text className="mt-3 text-sm text-slate-600">
              This will permanently remove #{selected?.header.wth_docno ?? ""}{" "}
              and all its line items. This action cannot be undone.
            </Text>
            {deleteError ? (
              <View className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3">
                <Text className="text-xs text-red-700">{deleteError}</Text>
              </View>
            ) : null}
            <View className="mt-4 flex-row gap-3">
              <Pressable
                onPress={() => setDeleteConfirmOpen(false)}
                disabled={deleting}
                className="flex-1 rounded-xl bg-slate-100 px-4 py-3 active:bg-slate-200"
              >
                <Text className="text-center text-sm font-semibold text-slate-700">
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void submitDelete()}
                disabled={deleting}
                className={`flex-1 rounded-xl px-4 py-3 ${
                  deleting ? "bg-rose-400" : "bg-rose-600 active:bg-rose-700"
                }`}
              >
                {deleting ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text className="text-center text-sm font-semibold text-white">
                    Delete
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={editOpen}
        transparent
        animationType="none"
        onRequestClose={() => (editing ? undefined : setEditOpen(false))}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-2xl rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-center justify-between">
              <View className="flex-1 pr-2">
                <Text className="text-lg font-bold text-slate-900">
                  Edit transaction
                </Text>
                {selected ? (
                  <Text
                    className="text-[11px] text-slate-500"
                    numberOfLines={1}
                  >
                    #{selected.header.wth_docno}
                    {selected.header.customer_name
                      ? ` · ${selected.header.customer_name}`
                      : ""}
                  </Text>
                ) : null}
              </View>
              <Pressable
                onPress={() => !editing && setEditOpen(false)}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-100"
              >
                <Ionicons name="close" size={20} color="#475569" />
              </Pressable>
            </View>

            <ScrollView style={{ maxHeight: 460 }} className="mt-4">
              {canBackdate ? (
                <>
                  <Text className="mb-1 text-sm font-medium text-slate-700">
                    Transaction date
                  </Text>
                  <Pressable
                    onPress={() => setEditDatePickerOpen(true)}
                    disabled={editing}
                    className="flex-row items-center gap-2 rounded-xl border border-slate-200 bg-slate-50 px-3 py-2.5 active:bg-slate-100"
                  >
                    <Ionicons
                      name="calendar-outline"
                      size={16}
                      color="#1858b8"
                    />
                    <Text className="flex-1 text-sm font-semibold text-slate-800">
                      {editDate ? formatDate(editDate) : "Select date"}
                    </Text>
                    <Ionicons
                      name="chevron-forward"
                      size={16}
                      color="#94a3b8"
                    />
                  </Pressable>
                </>
              ) : null}

              <Text
                className={`mb-1 text-sm font-medium text-slate-700 ${
                  canBackdate ? "mt-4" : ""
                }`}
              >
                Type
              </Text>
              <View className="flex-row rounded-xl bg-slate-100 p-1">
                {(
                  [
                    ["WI", "Walk-in"],
                    ["PU", "Pickup"],
                    ["DL", "Delivery"],
                  ] as const
                ).map(([key, label]) => {
                  const active = editType === key;
                  return (
                    <Pressable
                      key={key}
                      onPress={() => setEditType(key)}
                      disabled={editing}
                      className={`flex-1 items-center rounded-lg py-2 ${
                        active ? "bg-white" : ""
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

              <Text className="mb-1 mt-4 text-sm font-medium text-slate-700">
                Payment method
              </Text>
              <View className="flex-row rounded-xl bg-slate-100 p-1">
                {(
                  [
                    ["CS", "Cash"],
                    ["QR", "QR.PH"],
                    ["GC", "GCash"],
                    ["CH", "Charge"],
                    [null, "Pay Later"],
                  ] as const
                ).map(([key, label]) => {
                  const active = editPayoption === key;
                  return (
                    <Pressable
                      key={label}
                      onPress={() => setEditPayoption(key)}
                      disabled={editing}
                      className={`flex-1 items-center rounded-lg py-2 ${
                        active ? "bg-white" : ""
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

              <View className="mb-1 mt-4 flex-row items-center justify-between">
                <Text className="text-sm font-medium text-slate-700">
                  Items
                </Text>
                <Pressable
                  onPress={() => {
                    void ensureProductsLoaded();
                    setProductPickerOpen(true);
                  }}
                  disabled={editing}
                  className="flex-row items-center gap-1 rounded-full bg-brand-50 px-2.5 py-1 active:bg-brand-100"
                >
                  <Ionicons name="add" size={13} color="#1858b8" />
                  <Text className="text-xs font-semibold text-brand-700">
                    Add Item
                  </Text>
                </Pressable>
              </View>

              {visibleEditLines.length === 0 ? (
                <Text className="rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-500">
                  No items yet. Tap Add Item.
                </Text>
              ) : (
                visibleEditLines.map((l) => (
                  <View
                    key={`${l.wr_code}-${l._idx}`}
                    className="mb-2 rounded-xl bg-slate-50 p-3"
                  >
                    <View className="flex-row items-center justify-between">
                      <Text
                        className="flex-1 pr-2 text-sm font-medium text-slate-900"
                        numberOfLines={1}
                      >
                        {l.label}
                      </Text>
                      <Pressable
                        onPress={() => removeEditLine(l._idx)}
                        disabled={editing}
                        hitSlop={8}
                      >
                        <Ionicons
                          name="trash-outline"
                          size={16}
                          color="#b91c1c"
                        />
                      </Pressable>
                    </View>
                    <View className="mt-2 flex-row items-end gap-2">
                      <View className="flex-1">
                        <Text className="text-[10px] font-semibold uppercase text-slate-500">
                          Unit price
                        </Text>
                        <View className="mt-0.5 h-8 justify-center">
                          <Text className="text-sm text-slate-700">
                            {formatPeso(l.uprice)}
                          </Text>
                        </View>
                      </View>
                      <View className="flex-1">
                        <Text className="text-[10px] font-semibold uppercase text-slate-500">
                          Qty
                        </Text>
                        <View className="mt-0.5 flex-row items-center gap-1">
                          <Pressable
                            onPress={() =>
                              updateEditLine(l._idx, {
                                qty: Math.max(1, l.qty - 1),
                              })
                            }
                            disabled={editing || l.qty <= 1}
                            className={`h-8 w-8 items-center justify-center rounded-lg border border-slate-200 ${
                              editing || l.qty <= 1
                                ? "bg-slate-100 opacity-50"
                                : "bg-white active:bg-slate-50"
                            }`}
                          >
                            <Ionicons name="remove" size={14} color="#334155" />
                          </Pressable>
                          <View className="h-8 flex-1 items-center justify-center rounded-lg bg-white">
                            <Text className="text-sm font-semibold text-slate-900">
                              {l.qty}
                            </Text>
                          </View>
                          <Pressable
                            onPress={() =>
                              updateEditLine(l._idx, { qty: l.qty + 1 })
                            }
                            disabled={editing}
                            className={`h-8 w-8 items-center justify-center rounded-lg border border-slate-200 ${
                              editing
                                ? "bg-slate-100 opacity-50"
                                : "bg-white active:bg-slate-50"
                            }`}
                          >
                            <Ionicons name="add" size={14} color="#334155" />
                          </Pressable>
                        </View>
                      </View>
                      <View className="flex-1">
                        <Text className="text-[10px] font-semibold uppercase text-slate-500">
                          Subtotal
                        </Text>
                        <View className="mt-0.5 h-8 justify-center">
                          <Text className="text-sm font-semibold text-slate-900">
                            {formatPeso(l.qty * l.uprice)}
                          </Text>
                        </View>
                      </View>
                    </View>
                  </View>
                ))
              )}

              <View className="mt-3 flex-row items-center justify-between rounded-xl bg-slate-50 px-3 py-2">
                <Text className="text-sm font-semibold uppercase tracking-wide text-slate-600">
                  New total
                </Text>
                <Text className="text-lg font-bold text-slate-900">
                  {formatPeso(editTotal)}
                </Text>
              </View>

              {editError ? (
                <View className="mt-3 rounded-xl border border-red-200 bg-red-50 p-3">
                  <Text className="text-xs text-red-700">{editError}</Text>
                </View>
              ) : null}
            </ScrollView>

            <View className="mt-4 flex-row gap-3">
              <Pressable
                onPress={() => setEditOpen(false)}
                disabled={editing}
                className="flex-1 rounded-xl bg-slate-100 px-4 py-3 active:bg-slate-200"
              >
                <Text className="text-center text-sm font-semibold text-slate-700">
                  Cancel
                </Text>
              </Pressable>
              <Pressable
                onPress={() => void submitEdit()}
                disabled={editing}
                className={`flex-1 rounded-xl px-4 py-3 ${
                  editing
                    ? "bg-brand-500/60"
                    : "bg-brand-600 active:bg-brand-700"
                }`}
              >
                {editing ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <Text className="text-center text-sm font-semibold text-white">
                    Save
                  </Text>
                )}
              </Pressable>
            </View>
          </View>
        </View>
      </Modal>

      <Modal
        visible={productPickerOpen}
        transparent
        animationType="fade"
        onRequestClose={() => setProductPickerOpen(false)}
      >
        <View className="flex-1 items-center justify-center bg-black/50 px-6">
          <View className="w-full max-w-md rounded-2xl bg-white p-5 shadow">
            <View className="flex-row items-center justify-between">
              <Text className="text-lg font-bold text-slate-900">Add item</Text>
              <Pressable
                onPress={() => setProductPickerOpen(false)}
                hitSlop={10}
                className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-100"
              >
                <Ionicons name="close" size={20} color="#475569" />
              </Pressable>
            </View>
            {productsLoading ? (
              <View className="py-6">
                <ActivityIndicator />
              </View>
            ) : pickerProducts.length === 0 ? (
              <Text className="mt-3 rounded-xl bg-slate-50 p-3 text-center text-xs text-slate-500">
                No products available.
              </Text>
            ) : (
              <ScrollView style={{ maxHeight: 340 }} className="mt-3">
                {pickerSections.map((section) => (
                  <View key={section.title} className="mb-3">
                    <Text className="mb-1.5 text-[10px] font-semibold uppercase tracking-wider text-slate-500">
                      {section.title}
                    </Text>
                    {section.data.map((p) => (
                      <Pressable
                        key={p.wr_code}
                        onPress={() => addEditLine(p)}
                        className="mb-2 flex-row items-center justify-between rounded-xl bg-slate-50 p-3 active:bg-slate-100"
                      >
                        <View className="flex-1 pr-2">
                          <Text
                            className="text-sm font-medium text-slate-900"
                            numberOfLines={1}
                          >
                            {p.wr_desc}
                          </Text>
                          <Text className="text-[11px] text-slate-500">
                            {p.wr_code}
                          </Text>
                        </View>
                        <Text className="text-sm font-semibold text-slate-900">
                          {formatPeso(priceFor(p.wr_code, 1, editType) ?? 0)}
                        </Text>
                      </Pressable>
                    ))}
                  </View>
                ))}
              </ScrollView>
            )}
          </View>
        </View>
      </Modal>

      <DatePickerModal
        visible={editDatePickerOpen}
        mode="single"
        value={editDate}
        title="Transaction date"
        maxDate={todayISODate()}
        onClose={() => setEditDatePickerOpen(false)}
        onSelect={(d) => {
          setEditDate(d);
          setEditDatePickerOpen(false);
        }}
      />
    </View>
  );
}
