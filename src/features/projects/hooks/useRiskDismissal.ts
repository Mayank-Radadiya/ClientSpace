import { useState, useSyncExternalStore } from "react";

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

const getServerSnapshot = () => false;

export function useRiskDismissal(key: string): [boolean, () => void] {
  const [dismissedKey, setDismissedKey] = useState<string | null>(null);
  const stored = useSyncExternalStore(
    subscribe,
    () => {
      try {
        return sessionStorage.getItem(key) === "1";
      } catch {
        return false;
      }
    },
    getServerSnapshot,
  );

  function dismiss() {
    setDismissedKey(key);
    try {
      sessionStorage.setItem(key, "1");
    } catch {
      // Dismiss the banner even when storage is unavailable.
    }
  }

  return [stored || dismissedKey === key, dismiss];
}
