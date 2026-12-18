import { Stack } from "expo-router";

import ResetOnLeave from "@/components/ResetOnLeave";

export default function SettingsLayout() {
  return (
    <ResetOnLeave>
      <Stack screenOptions={{ headerShown: false }} />
    </ResetOnLeave>
  );
}
