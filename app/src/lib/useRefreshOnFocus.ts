import { useFocusEffect, useNavigation } from "expo-router";
import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Re-runs `refresh` every time the screen comes back into focus.
 *
 * Drawer/stack screens stay mounted after the first visit, so a mount-time
 * `useEffect` load only happens once. This hook fetches fresh data on every
 * return to the screen. If the screen mounted while focused, its first focus
 * is skipped because the screen's own mount effect already does the initial
 * (spinner) load. If it mounted in the background (e.g. remounted by
 * ResetOnLeave), the first focus does refresh, since that data is stale.
 */
export function useRefreshOnFocus(refresh: () => unknown) {
  const navigation = useNavigation();
  const [mountedFocused] = useState(() => navigation.isFocused());
  const skipNext = useRef(mountedFocused);

  // Keep the latest callback without re-running the focus effect when its
  // identity changes (e.g. a filter change already triggers its own load).
  const refreshRef = useRef(refresh);
  useEffect(() => {
    refreshRef.current = refresh;
  }, [refresh]);

  useFocusEffect(
    useCallback(() => {
      if (skipNext.current) {
        skipNext.current = false;
        return;
      }
      void refreshRef.current();
    }, []),
  );
}
