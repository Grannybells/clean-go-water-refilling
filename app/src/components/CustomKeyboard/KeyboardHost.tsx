import { Ionicons } from "@expo/vector-icons";
import { useState } from "react";
import { Pressable, Text, View } from "react-native";

import { useKeyboard } from "./KeyboardContext";

const NUMBER_ROW = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
const ROW_1 = ["q", "w", "e", "r", "t", "y", "u", "i", "o", "p"];
const ROW_2 = ["a", "s", "d", "f", "g", "h", "j", "k", "l"];
const ROW_3 = ["z", "x", "c", "v", "b", "n", "m"];

type ShiftState = "off" | "once" | "lock";

export default function KeyboardHost() {
  const { visible, onKey, onBackspace, dismiss } = useKeyboard();
  const [shift, setShift] = useState<ShiftState>("off");

  if (!visible) return null;

  const upper = shift !== "off";

  function tapShift() {
    setShift((prev) => {
      if (prev === "off") return "once";
      if (prev === "once") return "lock";
      return "off";
    });
  }

  function press(char: string) {
    onKey(upper ? char.toUpperCase() : char);
    if (shift === "once") setShift("off");
  }

  function renderKey(char: string, flex = 1) {
    return (
      <Pressable
        key={char}
        onPress={() => press(char)}
        style={{ flex }}
        className="mx-0.5 items-center justify-center rounded-lg bg-white py-3 shadow-sm active:bg-slate-100"
      >
        <Text className="text-base font-semibold text-slate-900">
          {upper ? char.toUpperCase() : char}
        </Text>
      </Pressable>
    );
  }

  return (
    <View className="absolute inset-x-0 bottom-0 z-50 border-t border-slate-200 bg-slate-100 px-2 pb-3 pt-2">
      <View className="flex-row">{NUMBER_ROW.map((c) => renderKey(c))}</View>
      <View className="mt-1.5 flex-row">{ROW_1.map((c) => renderKey(c))}</View>
      <View className="mt-1.5 flex-row px-[5%]">
        {ROW_2.map((c) => renderKey(c))}
      </View>
      <View className="mt-1.5 flex-row">
        <Pressable
          onPress={tapShift}
          style={{ flex: 1.5 }}
          className={`mx-0.5 items-center justify-center rounded-lg py-3 shadow-sm active:bg-slate-200 ${
            shift === "off" ? "bg-white" : "bg-brand-100"
          }`}
        >
          <Ionicons
            name={shift === "lock" ? "lock-closed" : "arrow-up"}
            size={16}
            color={shift === "off" ? "#475569" : "#1858b8"}
          />
        </Pressable>
        {ROW_3.map((c) => renderKey(c))}
        <Pressable
          onPress={onBackspace}
          style={{ flex: 1.5 }}
          className="mx-0.5 items-center justify-center rounded-lg bg-white py-3 shadow-sm active:bg-slate-200"
        >
          <Ionicons name="backspace-outline" size={18} color="#475569" />
        </Pressable>
      </View>
      <View className="mt-1.5 flex-row">
        {renderKey(",")}
        {renderKey(".")}
        <Pressable
          onPress={() => press(" ")}
          style={{ flex: 5 }}
          className="mx-0.5 items-center justify-center rounded-lg bg-white py-3 shadow-sm active:bg-slate-100"
        >
          <Text className="text-xs font-semibold text-slate-500">space</Text>
        </Pressable>
        {renderKey("-")}
        <Pressable
          onPress={dismiss}
          style={{ flex: 2 }}
          className="mx-0.5 items-center justify-center rounded-lg bg-brand-600 py-3 shadow-sm active:bg-brand-700"
        >
          <Text className="text-sm font-semibold text-white">Done</Text>
        </Pressable>
      </View>
    </View>
  );
}
