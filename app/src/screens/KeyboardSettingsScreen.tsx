import { Ionicons } from "@expo/vector-icons";
import { Platform, Pressable, ScrollView, Text, View } from "react-native";

import { useKeyboard } from "@/components/CustomKeyboard/KeyboardContext";
import { setKeyboardEnabled } from "@/lib/keyboardSettings";

export default function KeyboardSettingsScreen() {
  const { enabled, setEnabled } = useKeyboard();

  async function toggle(next: boolean) {
    setEnabled(next);
    await setKeyboardEnabled(next);
  }

  return (
    <ScrollView
      className="flex-1 bg-brand-50"
      contentContainerStyle={{ padding: 16, paddingBottom: 48 }}
    >
      <View className="rounded-2xl bg-white p-5 shadow-sm">
        <View className="flex-row items-center gap-2">
          <Ionicons name="keypad-outline" size={18} color="#1858b8" />
          <Text className="text-sm font-semibold uppercase tracking-wide text-slate-500">
            On-screen keyboard
          </Text>
        </View>

        <Text className="mt-3 text-sm text-slate-600">
          When enabled, text fields open a custom QWERTY keyboard instead of
          the system keyboard. Turn this off when a physical keyboard is
          connected.
        </Text>

        <View className="mt-4 flex-row items-center justify-between rounded-xl bg-slate-50 px-3 py-2.5">
          <View className="flex-1 pr-3">
            <Text className="text-sm font-semibold text-slate-900">
              Use custom keyboard
            </Text>
            <Text className="text-[11px] text-slate-500">
              Current: {enabled ? "Enabled" : "Disabled"} · Platform:{" "}
              {Platform.OS}
            </Text>
          </View>
          <Pressable
            onPress={() => void toggle(!enabled)}
            className={`h-8 w-14 rounded-full p-1 ${
              enabled ? "bg-brand-600" : "bg-slate-300"
            }`}
          >
            <View
              className={`h-6 w-6 rounded-full bg-white shadow ${
                enabled ? "ml-6" : "ml-0"
              }`}
            />
          </Pressable>
        </View>
      </View>
    </ScrollView>
  );
}
