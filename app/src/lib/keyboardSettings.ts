import { Platform } from "react-native";

import { storage } from "./storage";

const KEY = "keyboard.enabled";

export function defaultKeyboardEnabled(): boolean {
  return Platform.OS === "android" || Platform.OS === "ios";
}

export async function getKeyboardEnabled(): Promise<boolean> {
  const stored = await storage.get<boolean>(KEY);
  if (stored === null || stored === undefined) return defaultKeyboardEnabled();
  return stored;
}

export function setKeyboardEnabled(enabled: boolean): Promise<void> {
  return storage.set(KEY, enabled);
}
