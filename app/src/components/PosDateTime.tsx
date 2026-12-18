import { Ionicons } from "@expo/vector-icons";
import { useEffect, useState } from "react";
import { Pressable, Text, View } from "react-native";

import DatePickerModal from "@/components/DatePickerModal";
import { useAuth } from "@/context/AuthContext";
import { useTransactionDate } from "@/context/TransactionDateContext";
import { todayISODate } from "@/lib/dates";

function pad(n: number): string {
  return String(n).padStart(2, "0");
}

function formatTime(d: Date): string {
  let h = d.getHours();
  const m = pad(d.getMinutes());
  const ampm = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return `${h}:${m} ${ampm}`;
}

function formatISO(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const date = new Date(y, (m ?? 1) - 1, d ?? 1);
  return date.toLocaleDateString(undefined, {
    weekday: "short",
    month: "short",
    day: "numeric",
    year: "numeric",
  });
}

/**
 * Transaction date + live clock shown in the POS orders panel.
 * Users with `water.pos.backdate` can tap the date to back-date the sale;
 * long-press (or the reset button) returns to today.
 */
export default function PosDateTime() {
  const { hasModule } = useAuth();
  const canBackdate = hasModule("water.pos.backdate");
  const { txnDate, setTxnDate, isBackdated, resetToToday } =
    useTransactionDate();

  const [now, setNow] = useState(() => new Date());
  const [pickerOpen, setPickerOpen] = useState(false);

  useEffect(() => {
    const align = 60_000 - (Date.now() % 60_000);
    let interval: ReturnType<typeof setInterval> | null = null;
    const timeout = setTimeout(() => {
      setNow(new Date());
      interval = setInterval(() => setNow(new Date()), 60_000);
    }, align);
    return () => {
      clearTimeout(timeout);
      if (interval) clearInterval(interval);
    };
  }, []);

  // Without backdate permission: plain, read-only date & time (no input look).
  if (!canBackdate) {
    return (
      <View className="border-b border-slate-200 px-4 py-3">
        <Text className="text-xs font-semibold uppercase text-slate-500">
          Date & Time
        </Text>
        <View className="mt-1.5 flex-row items-center justify-between">
          <Text
            className="flex-1 text-sm font-semibold text-slate-700"
            numberOfLines={1}
          >
            {formatISO(todayISODate())} – {formatTime(now)}
          </Text>
        </View>
      </View>
    );
  }

  const highlighted = isBackdated;

  return (
    <>
      <View className="border-b border-slate-200 px-4 py-3">
        <Text className="text-xs font-semibold uppercase text-slate-500">
          Date & Time
        </Text>
        <View className="mt-2 flex-row items-center gap-2">
          <Pressable
            onPress={() => setPickerOpen(true)}
            onLongPress={() => resetToToday()}
            className={`flex-1 flex-row items-center gap-2 rounded-xl border px-3 py-2 ${
              highlighted
                ? "border-amber-400 bg-amber-50 active:bg-amber-100"
                : "border-slate-200 bg-white active:bg-slate-50"
            }`}
          >
            <Ionicons
              name="calendar-outline"
              size={16}
              color={highlighted ? "#b45309" : "#64748b"}
            />
            <Text
              className={`flex-1 text-sm font-semibold ${
                highlighted ? "text-amber-800" : "text-slate-800"
              }`}
              numberOfLines={1}
            >
              {formatISO(txnDate)} – {formatTime(now)}
            </Text>
            <Ionicons
              name="chevron-down"
              size={14}
              color={highlighted ? "#b45309" : "#94a3b8"}
            />
          </Pressable>

          {highlighted ? (
            <Pressable
              onPress={() => resetToToday()}
              hitSlop={8}
              accessibilityRole="button"
              accessibilityLabel="Reset to today"
              className="h-9 w-9 items-center justify-center rounded-full border border-amber-300 bg-amber-50 active:bg-amber-100"
            >
              <Ionicons name="refresh" size={18} color="#b45309" />
            </Pressable>
          ) : null}
        </View>
      </View>

      <DatePickerModal
        visible={pickerOpen}
        value={txnDate}
        title="Transaction date"
        maxDate={todayISODate()}
        onClose={() => setPickerOpen(false)}
        onSelect={(d) => setTxnDate(d)}
      />
    </>
  );
}
