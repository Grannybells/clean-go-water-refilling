import RequireModule from "@/components/RequireModule";
import SettingsScreen from "@/screens/SettingsScreen";
import { useScreenTitle } from "@/lib/useScreenTitle";

export default function DeviceSettings() {
  useScreenTitle("Device");
  return (
    <RequireModule module="settings.device.view">
      <SettingsScreen />
    </RequireModule>
  );
}
