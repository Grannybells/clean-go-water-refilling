import { storage } from "./storage";

// The receipt printer chosen on this device. Kept on the device only, since
// each tablet pairs with its own printer.

export type PaperWidth = 32 | 48;

export type PrinterConfig =
  | {
      type: "bluetooth";
      name: string;
      address: string;
      width: PaperWidth;
    }
  | {
      type: "usb";
      name: string;
      vendorId: number;
      productId: number;
      width: PaperWidth;
    };

const KEY = "printer.config";

export function getPrinterConfig(): Promise<PrinterConfig | null> {
  return storage.get<PrinterConfig>(KEY);
}

export function savePrinterConfig(config: PrinterConfig): Promise<void> {
  return storage.set(KEY, config);
}

export function clearPrinterConfig(): Promise<void> {
  return storage.remove(KEY);
}
