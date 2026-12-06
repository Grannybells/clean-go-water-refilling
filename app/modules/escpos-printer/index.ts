import { requireOptionalNativeModule } from "expo";

export interface BluetoothPrinter {
  name: string;
  address: string;
}

export interface UsbPrinter {
  name: string;
  vendorId: number;
  productId: number;
}

interface EscPosPrinterNative {
  listBluetoothPrinters(): Promise<BluetoothPrinter[]>;
  printBluetooth(address: string, data: number[]): Promise<void>;
  listUsbPrinters(): Promise<UsbPrinter[]>;
  printUsb(vendorId: number, productId: number, data: number[]): Promise<void>;
}

// null on web, iOS, and Expo Go (the module is only in Android dev/release builds).
export default requireOptionalNativeModule<EscPosPrinterNative>("EscPosPrinter");
