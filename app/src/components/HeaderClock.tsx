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
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

function formatLiveDate(d: Date): string {
  return d.toLocaleDateString(undefined, {
    weekday: "long",
    month: "long",
    day: "numeric",
  });
}

export default function HeaderClock() {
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

  return (
    <>
      <View className="mr-4 flex-row items-center gap-2">
        {canBackdate ? (
          <Pressable
            onPress={() => setPickerOpen(true)}
            onLongPress={() => resetToToday()}
            className={`flex-row items-center gap-1.5 rounded-full border px-2.5 py-1 ${
              isBackdated
                ? "border-amber-400 bg-amber-100 active:bg-amber-200"
                : "border-slate-200 bg-white active:bg-slate-100"
            }`}
          >
            <Ionicons
              name="calendar-outline"
              size={12}
              color={isBackdated ? "#b45309" : "#64748b"}
            />
            <Text
              className={`text-xs font-semibold ${
                isBackdated ? "text-amber-800" : "text-slate-700"
              }`}
            >
              {formatISO(txnDate)}
            </Text>
          </Pressable>
        ) : (
          <Text>{formatLiveDate(now)}</Text>
        )}
        <Text>{formatTime(now)}</Text>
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
