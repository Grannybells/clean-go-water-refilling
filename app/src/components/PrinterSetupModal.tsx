import { Ionicons } from "@expo/vector-icons";
import { useCallback, useEffect, useState } from "react";
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  Text,
  View,
} from "react-native";

import EscPosPrinter from "../../modules/escpos-printer";
import {
  ensureBluetoothPermission,
  nativePrintingAvailable,
  printTestPage,
} from "@/lib/printer";
import {
  clearPrinterConfig,
  getPrinterConfig,
  savePrinterConfig,
  type PaperWidth,
  type PrinterConfig,
} from "@/lib/printerSettings";

type Kind = "bluetooth" | "usb";

interface Found {
  key: string;
  name: string;
  detail: string;
  config: (width: PaperWidth) => PrinterConfig;
}

function errorText(err: unknown): string {
  const raw = err instanceof Error ? err.message : "Something went wrong.";
  return raw.split("Caused by:").pop()?.trim() || raw;
}

function isSame(a: PrinterConfig | null, b: PrinterConfig): boolean {
  if (!a || a.type !== b.type) return false;
  if (a.type === "bluetooth" && b.type === "bluetooth") {
    return a.address === b.address;
  }
  if (a.type === "usb" && b.type === "usb") {
    return a.vendorId === b.vendorId && a.productId === b.productId;
  }
  return false;
}

export default function PrinterSetupModal({
  visible,
  onClose,
}: {
  visible: boolean;
  onClose: () => void;
}) {
  const [config, setConfig] = useState<PrinterConfig | null>(null);
  const [kind, setKind] = useState<Kind>("bluetooth");
  const [width, setWidth] = useState<PaperWidth>(48);
  const [found, setFound] = useState<Found[]>([]);
  const [scanning, setScanning] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [testState, setTestState] = useState<
    "idle" | "printing" | "done" | "failed"
  >("idle");
  const [testError, setTestError] = useState<string | null>(null);

  const scan = useCallback(async (which: Kind) => {
    if (!EscPosPrinter) return;
    setScanning(true);
    setError(null);
    try {
      if (which === "bluetooth") {
        await ensureBluetoothPermission();
        const list = await EscPosPrinter.listBluetoothPrinters();
        setFound(
          list.map((d) => ({
            key: d.address,
            name: d.name,
            detail: d.address,
            config: (w) => ({
              type: "bluetooth",
              name: d.name,
              address: d.address,
              width: w,
            }),
          })),
        );
      } else {
        const list = await EscPosPrinter.listUsbPrinters();
        setFound(
          list.map((d) => ({
            key: `${d.vendorId}:${d.productId}`,
            name: d.name,
            detail: `USB ${d.vendorId.toString(16)}:${d.productId.toString(16)}`,
            config: (w) => ({
              type: "usb",
              name: d.name,
              vendorId: d.vendorId,
              productId: d.productId,
              width: w,
            }),
          })),
        );
      }
    } catch (err) {
      setFound([]);
      setError(errorText(err));
    } finally {
      setScanning(false);
    }
  }, []);

  useEffect(() => {
    if (!visible) return;
    let cancelled = false;
    void getPrinterConfig().then((saved) => {
      if (cancelled) return;
      setConfig(saved);
      setTestState("idle");
      const k = saved?.type ?? "bluetooth";
      setKind(k);
      if (saved) setWidth(saved.width);
      void scan(k);
    });
    return () => {
      cancelled = true;
    };
  }, [visible, scan]);

  async function choose(next: PrinterConfig) {
    await savePrinterConfig(next);
    setConfig(next);
    setTestState("idle");
  }

  async function changeWidth(w: PaperWidth) {
    setWidth(w);
    if (config) await choose({ ...config, width: w });
  }

  async function forget() {
    await clearPrinterConfig();
    setConfig(null);
    setTestState("idle");
  }

  async function test() {
    if (!config) return;
    setTestState("printing");
    setTestError(null);
    try {
      await printTestPage(config);
      setTestState("done");
    } catch (err) {
      setTestState("failed");
      setTestError(errorText(err));
    }
  }

  return (
    <Modal
      visible={visible}
      transparent
      animationType="none"
      onRequestClose={onClose}
    >
      <View className="flex-1 items-center justify-center bg-black/50 px-6">
        <View className="w-full max-w-lg rounded-2xl bg-white p-5 shadow">
          <View className="flex-row items-center justify-between">
            <Text className="text-lg font-bold text-slate-900">
              Receipt printer
            </Text>
            <Pressable
              onPress={onClose}
              hitSlop={10}
              className="h-9 w-9 items-center justify-center rounded-full active:bg-slate-100"
            >
              <Ionicons name="close" size={20} color="#475569" />
            </Pressable>
          </View>

          {!nativePrintingAvailable ? (
            <View className="mt-3 rounded-xl border border-amber-200 bg-amber-50 p-3">
              <Text className="text-sm text-amber-800">
                Bluetooth and USB printing work only in the installed Android
                app, not in Expo Go or the browser.
              </Text>
            </View>
          ) : (
            <>
              <View className="mt-3 rounded-xl border border-slate-200 bg-slate-50 p-3">
                <Text className="text-[10px] font-semibold uppercase tracking-wide text-slate-500">
                  Current printer
                </Text>
                {config ? (
                  <View className="mt-1 flex-row items-center justify-between">
                    <View className="flex-1 pr-2">
                      <Text
                        className="text-sm font-semibold text-slate-900"
                        numberOfLines={1}
                      >
                        {config.name}
                      </Text>
                      <Text className="text-[11px] text-slate-500">
                        {config.type === "bluetooth" ? "Bluetooth" : "USB"} ·{" "}
                        {config.width === 48 ? "80mm" : "58mm"} paper
                      </Text>
                    </View>
                    <Pressable onPress={() => void forget()} hitSlop={8}>
                      <Text className="text-[11px] font-semibold text-red-600">
                        Remove
                      </Text>
                    </Pressable>
                  </View>
                ) : (
                  <Text className="mt-1 text-sm italic text-slate-400">
                    None. Choose a printer below.
                  </Text>
                )}
              </View>

              <Text className="mb-1 mt-4 text-sm font-medium text-slate-700">
                Paper width
              </Text>
              <View className="flex-row rounded-xl bg-slate-100 p-1">
                {(
                  [
                    { w: 32, label: "58mm" },
                    { w: 48, label: "80mm" },
                  ] as const
                ).map((o) => (
                  <Pressable
                    key={o.w}
                    onPress={() => void changeWidth(o.w)}
                    className={`flex-1 items-center rounded-lg py-2 ${
                      width === o.w ? "bg-white" : ""
                    }`}
                  >
                    <Text
                      className={`text-xs font-semibold ${
                        width === o.w ? "text-brand-700" : "text-slate-600"
                      }`}
                    >
                      {o.label}
                    </Text>
                  </Pressable>
                ))}
              </View>

              <View className="mb-1 mt-4 flex-row items-center justify-between">
                <View className="flex-row rounded-xl bg-slate-100 p-1">
                  {(
                    [
                      { k: "bluetooth", label: "Bluetooth" },
                      { k: "usb", label: "USB" },
                    ] as const
                  ).map((o) => (
                    <Pressable
                      key={o.k}
                      onPress={() => {
                        setKind(o.k);
                        void scan(o.k);
                      }}
                      className={`items-center rounded-lg px-4 py-2 ${
                        kind === o.k ? "bg-white" : ""
                      }`}
                    >
                      <Text
                        className={`text-xs font-semibold ${
                          kind === o.k ? "text-brand-700" : "text-slate-600"
                        }`}
                      >
                        {o.label}
                      </Text>
                    </Pressable>
                  ))}
                </View>
                <Pressable
                  onPress={() => void scan(kind)}
                  disabled={scanning}
                  hitSlop={8}
                  className="flex-row items-center"
                >
                  <Ionicons name="refresh" size={14} color="#1858b8" />
                  <Text className="ml-1 text-xs font-semibold text-brand-700">
                    Refresh
                  </Text>
                </Pressable>
              </View>

              <View className="mt-1 overflow-hidden rounded-xl border border-slate-200">
                {scanning ? (
                  <View className="items-center py-6">
                    <ActivityIndicator />
                  </View>
                ) : error ? (
                  <View className="p-3">
                    <Text className="text-sm text-red-700">{error}</Text>
                  </View>
                ) : found.length === 0 ? (
                  <View className="p-3">
                    <Text className="text-xs text-slate-500">
                      {kind === "bluetooth"
                        ? "No paired printers. Pair the printer first in Android Settings → Bluetooth (PIN is usually 0000 or 1234), then tap Refresh."
                        : "No USB printer found. Connect it with an OTG cable, turn it on, then tap Refresh."}
                    </Text>
                  </View>
                ) : (
                  <ScrollView style={{ maxHeight: 220 }}>
                    {found.map((d, i) => {
                      const next = d.config(width);
                      const selected = isSame(config, next);
                      return (
                        <Pressable
                          key={d.key}
                          onPress={() => void choose(next)}
                          className={`flex-row items-center px-3 py-2.5 ${
                            i > 0 ? "border-t border-slate-100" : ""
                          } ${selected ? "bg-brand-50" : "active:bg-slate-50"}`}
                        >
                          <Ionicons
                            name={
                              kind === "bluetooth"
                                ? "bluetooth"
                                : "hardware-chip-outline"
                            }
                            size={16}
                            color="#475569"
                          />
                          <View className="ml-2 flex-1">
                            <Text
                              className="text-sm font-medium text-slate-900"
                              numberOfLines={1}
                            >
                              {d.name}
                            </Text>
                            <Text className="text-[11px] text-slate-500">
                              {d.detail}
                            </Text>
                          </View>
                          {selected ? (
                            <Ionicons
                              name="checkmark-circle"
                              size={18}
                              color="#059669"
                            />
                          ) : null}
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                )}
              </View>

              {testState === "failed" && testError ? (
                <Text className="mt-3 text-xs text-red-700">{testError}</Text>
              ) : testState === "done" ? (
                <Text className="mt-3 text-xs text-emerald-700">
                  Test page sent.
                </Text>
              ) : null}

              <Pressable
                disabled={!config || testState === "printing"}
                onPress={() => void test()}
                className={`mt-4 flex-row items-center justify-center rounded-xl px-4 py-3 ${
                  config && testState !== "printing"
                    ? "bg-brand-600 active:bg-brand-700"
                    : "bg-brand-500/50"
                }`}
              >
                {testState === "printing" ? (
                  <ActivityIndicator color="#ffffff" />
                ) : (
                  <>
                    <Ionicons name="print-outline" size={16} color="#ffffff" />
                    <Text className="ml-2 text-sm font-semibold text-white">
                      Print test page
                    </Text>
                  </>
                )}
              </Pressable>
            </>
          )}
        </View>
      </View>
    </Modal>
  );
}
