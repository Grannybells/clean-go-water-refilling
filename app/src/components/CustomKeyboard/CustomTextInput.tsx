import {
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from "react";
import {
  TextInput,
  type TextInputProps,
  type NativeSyntheticEvent,
  type TextInputSelectionChangeEventData,
} from "react-native";

import { useKeyboard } from "./KeyboardContext";

let NEXT_ID = 1;

export type CustomTextInputProps = Omit<
  TextInputProps,
  "showSoftInputOnFocus"
> & {
  value: string;
  onChangeText: (next: string) => void;
};

const CustomTextInput = forwardRef<TextInput, CustomTextInputProps>(
  function CustomTextInput(props, ref) {
    const { value, onChangeText, onFocus, onBlur, onSelectionChange, ...rest } =
      props;
    const { enabled, register, unregister } = useKeyboard();
    const [sel, setSel] = useState<{ start: number; end: number }>({
      start: value.length,
      end: value.length,
    });
    const inputRef = useRef<TextInput | null>(null);
    useImperativeHandle(ref, () => inputRef.current as TextInput);
    const idRef = useRef<number | null>(null);

    function handleFocus(e: Parameters<NonNullable<TextInputProps["onFocus"]>>[0]) {
      if (enabled) {
        const id = idRef.current ?? NEXT_ID++;
        idRef.current = id;
        register({
          id,
          value,
          setValue: onChangeText,
          selection: sel,
          onSelectionChange: setSel,
        });
      }
      onFocus?.(e);
    }

    function handleBlur(e: Parameters<NonNullable<TextInputProps["onBlur"]>>[0]) {
      if (idRef.current !== null) unregister(idRef.current);
      onBlur?.(e);
    }

    function handleSelectionChange(
      e: NativeSyntheticEvent<TextInputSelectionChangeEventData>,
    ) {
      setSel(e.nativeEvent.selection);
      if (enabled && idRef.current !== null) {
        register({
          id: idRef.current,
          value,
          setValue: onChangeText,
          selection: e.nativeEvent.selection,
          onSelectionChange: setSel,
        });
      }
      onSelectionChange?.(e);
    }

    // Keep context in sync when parent-driven value changes while focused.
    useEffect(() => {
      if (!enabled || idRef.current === null) return;
      register({
        id: idRef.current,
        value,
        setValue: onChangeText,
        selection: sel,
        onSelectionChange: setSel,
      });
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [value, enabled]);

    return (
      <TextInput
        ref={inputRef}
        {...rest}
        value={value}
        onChangeText={onChangeText}
        onFocus={handleFocus}
        onBlur={handleBlur}
        onSelectionChange={handleSelectionChange}
        showSoftInputOnFocus={!enabled}
      />
    );
  },
);

export default CustomTextInput;
