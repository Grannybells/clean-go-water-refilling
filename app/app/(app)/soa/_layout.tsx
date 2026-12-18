import { Stack } from "expo-router";

import ResetOnLeave from "@/components/ResetOnLeave";

export default function SoaLayout() {
  return (
    <ResetOnLeave>
      <Stack screenOptions={{ headerShown: false }} />
    </ResetOnLeave>
  );
}
