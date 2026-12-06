import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";

import {
  defaultKeyboardEnabled,
  getKeyboardEnabled,
} from "@/lib/keyboardSettings";

type Setter = (next: string) => void;

interface Target {
  id: number;
  value: string;
  setValue: Setter;
  selection: { start: number; end: number };
  onSelectionChange: (sel: { start: number; end: number }) => void;
}

interface KeyboardContextValue {
  enabled: boolean;
  setEnabled: (next: boolean) => void;
  visible: boolean;
  target: Target | null;
  register: (target: Target) => void;
  unregister: (id: number) => void;
  onKey: (char: string) => void;
  onBackspace: () => void;
  dismiss: () => void;
}

const KeyboardContext = createContext<KeyboardContextValue | null>(null);

export function useKeyboard(): KeyboardContextValue {
  const ctx = useContext(KeyboardContext);
  if (!ctx) {
    throw new Error("useKeyboard must be used inside <KeyboardProvider>");
  }
  return ctx;
}

export function KeyboardProvider({ children }: { children: ReactNode }) {
  const [enabled, setEnabledState] = useState<boolean>(() =>
    defaultKeyboardEnabled(),
  );
  const [target, setTarget] = useState<Target | null>(null);
  const targetRef = useRef<Target | null>(null);

  useEffect(() => {
    void getKeyboardEnabled().then(setEnabledState);
  }, []);

  const register = useCallback((t: Target) => {
    targetRef.current = t;
    setTarget(t);
  }, []);

  const unregister = useCallback((id: number) => {
    if (targetRef.current?.id === id) {
      targetRef.current = null;
      setTarget(null);
    }
  }, []);

  const applyEdit = useCallback(
    (producer: (value: string, start: number, end: number) => {
      value: string;
      caret: number;
    }) => {
      const t = targetRef.current;
      if (!t) return;
      const start = Math.min(t.selection.start, t.selection.end);
      const end = Math.max(t.selection.start, t.selection.end);
      const { value, caret } = producer(t.value, start, end);
      t.setValue(value);
      const nextSel = { start: caret, end: caret };
      t.onSelectionChange(nextSel);
      const next: Target = { ...t, value, selection: nextSel };
      targetRef.current = next;
      setTarget(next);
    },
    [],
  );

  const onKey = useCallback(
    (char: string) => {
      applyEdit((value, start, end) => ({
        value: value.slice(0, start) + char + value.slice(end),
        caret: start + char.length,
      }));
    },
    [applyEdit],
  );

  const onBackspace = useCallback(() => {
    applyEdit((value, start, end) => {
      if (start !== end) {
        return {
          value: value.slice(0, start) + value.slice(end),
          caret: start,
        };
      }
      if (start === 0) return { value, caret: 0 };
      return {
        value: value.slice(0, start - 1) + value.slice(end),
        caret: start - 1,
      };
    });
  }, [applyEdit]);

  const dismiss = useCallback(() => {
    targetRef.current = null;
    setTarget(null);
  }, []);

  const setEnabled = useCallback((next: boolean) => {
    setEnabledState(next);
    if (!next) {
      targetRef.current = null;
      setTarget(null);
    }
  }, []);

  const value = useMemo<KeyboardContextValue>(
    () => ({
      enabled,
      setEnabled,
      visible: enabled && target !== null,
      target,
      register,
      unregister,
      onKey,
      onBackspace,
      dismiss,
    }),
    [enabled, setEnabled, target, register, unregister, onKey, onBackspace, dismiss],
  );

  return (
    <KeyboardContext.Provider value={value}>
      {children}
    </KeyboardContext.Provider>
  );
}
