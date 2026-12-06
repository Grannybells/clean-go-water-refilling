import { useFocusEffect, useNavigation } from "expo-router";
import { useCallback } from "react";

export function useScreenTitle(title: string) {
  const navigation = useNavigation();
  useFocusEffect(
    useCallback(() => {
      navigation.getParent()?.setOptions({ title });
    }, [navigation, title]),
  );
}
