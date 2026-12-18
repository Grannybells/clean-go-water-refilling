import { useNavigation } from "expo-router";
import { Fragment, useEffect, useState, type ReactNode } from "react";

/**
 * Wrap a drawer section's content. When the user switches to another drawer
 * screen, the content is remounted so every bit of local state starts fresh
 * on the next visit (search text, filters, selected date, open dialogs,
 * unsaved forms). Pushing a detail page inside the section is not "leaving".
 *
 * Must be rendered directly in a drawer route (a route file or a section's
 * _layout), so `useNavigation()` resolves to the drawer screen.
 */
export default function ResetOnLeave({ children }: { children: ReactNode }) {
  const navigation = useNavigation();
  const [resetKey, setResetKey] = useState(0);

  useEffect(() => {
    return navigation.addListener("blur", () => {
      setResetKey((k) => k + 1);
    });
  }, [navigation]);

  return <Fragment key={resetKey}>{children}</Fragment>;
}
