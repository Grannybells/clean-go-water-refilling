import { PermissionsAndroid, Platform } from "react-native";

import EscPosPrinter from "../../modules/escpos-printer";
import { PRINT_BRIDGE_URL, RECEIPT_WIDTH } from "./constants";
import { getPrinterConfig, type PrinterConfig } from "./printerSettings";
import {
  buildReceipt,
  buildShiftReport,
  type ReceiptData,
  type ShiftReportData,
} from "./receipt";

export const nativePrintingAvailable = EscPosPrinter !== null;

// Native errors arrive as "Call to function ... rejected.\n→ Caused by: <msg>".
function cleanError(err: unknown, fallback: string): Error {
  const raw = err instanceof Error ? err.message : String(err ?? "");
  const caused = raw.split("Caused by:").pop()?.trim();
  return new Error(caused || fallback);
}

export async function ensureBluetoothPermission(): Promise<void> {
  if (Platform.OS !== "android" || Number(Platform.Version) < 31) return;
  const result = await PermissionsAndroid.request(
    PermissionsAndroid.PERMISSIONS.BLUETOOTH_CONNECT,
  );
  if (result !== PermissionsAndroid.RESULTS.GRANTED) {
    throw new Error("Allow Nearby devices permission to print over Bluetooth.");
  }
}

// Desktop/web testing only: the print-bridge service on the PC.
async function sendToBridge(data: number[]): Promise<void> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 15000);
  let response: Response;
  try {
    response = await fetch(`${PRINT_BRIDGE_URL}/print`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ data }),
      signal: controller.signal,
    });
  } catch {
    throw new Error("Printer service not reachable. Is print-bridge running?");
  } finally {
    clearTimeout(timer);
  }
  if (!response.ok) {
    const body = (await response.json().catch(() => null)) as {
      message?: string;
    } | null;
    throw new Error(body?.message ?? `Print failed (${response.status})`);
  }
}

async function send(config: PrinterConfig | null, data: number[]) {
  if (!config || !EscPosPrinter) {
    if (Platform.OS === "web") return sendToBridge(data);
    if (!EscPosPrinter) {
      throw new Error("Printing needs the installed app build, not Expo Go.");
    }
    throw new Error("No receipt printer set up. Tap the printer icon to choose one.");
  }
  try {
    if (config.type === "bluetooth") {
      await ensureBluetoothPermission();
      await EscPosPrinter.printBluetooth(config.address, data);
    } else {
      await EscPosPrinter.printUsb(config.vendorId, config.productId, data);
    }
  } catch (err) {
    throw cleanError(err, "Print failed.");
  }
}

// Every sale prints twice in one job, cut between: one for the customer and
// one for the store.
const RECEIPT_COPIES = ["CUSTOMER COPY", "STORE COPY"];

export async function printReceipt(receipt: ReceiptData): Promise<void> {
  const config = await getPrinterConfig();
  const width = config?.width ?? RECEIPT_WIDTH;
  const data = RECEIPT_COPIES.flatMap((copyLabel) =>
    buildReceipt({ ...receipt, copyLabel }, width),
  );
  await send(config, data);
}

export async function printShiftReport(data: ShiftReportData): Promise<void> {
  const config = await getPrinterConfig();
  const width = config?.width ?? RECEIPT_WIDTH;
  await send(config, buildShiftReport(data, width));
}

export async function printTestPage(config: PrinterConfig): Promise<void> {
  const data = buildReceipt(
    {
      docno: "TEST PRINT",
      printedAt: new Date(),
      mode: "walkin",
      paymentLabel: "Cash",
      payLater: false,
      lines: [{ desc: "Printer test - 5 Gallon Refill", qty: 1, unit: 0 }],
      total: 0,
      tendered: 0,
      change: 0,
    },
    config.width,
  );
  await send(config, data);
}
