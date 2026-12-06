import KeyboardSettingsScreen from "@/screens/KeyboardSettingsScreen";
import { useScreenTitle } from "@/lib/useScreenTitle";

export default function KeyboardSetup() {
  useScreenTitle("Keyboard");
  return <KeyboardSettingsScreen />;
}
