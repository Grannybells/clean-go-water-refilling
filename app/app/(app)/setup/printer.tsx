import PrinterSettingsScreen from "@/screens/PrinterSettingsScreen";
import { useScreenTitle } from "@/lib/useScreenTitle";

export default function PrinterSetup() {
  useScreenTitle("Printer");
  return <PrinterSettingsScreen />;
}
