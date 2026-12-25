"use client";

import { useEffect } from "react";

export function useInvoicePdfPolling(preparing: boolean, refresh: () => void) {
  useEffect(() => {
    if (!preparing) return;

    // PDF jobs finish outside the cached tRPC read path.
    const poll = window.setInterval(() => {
      if (document.visibilityState === "visible") refresh();
    }, 3000);
    return () => window.clearInterval(poll);
  }, [preparing, refresh]);
}
