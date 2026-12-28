"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { trpc } from "@/trpc/client";

const POLL_INTERVAL_MS = 2500;
const POLL_LIMIT_MS = 25000;

type SettlementState =
  | "checking"
  | "paid"
  | "failed"
  | "unavailable"
  | "waiting";

export function usePaymentSettlement(invoiceId: string, enabled: boolean) {
  const router = useRouter();
  const { client } = trpc.useUtils();
  const [state, setState] = useState<SettlementState>("checking");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    if (!enabled) return;
    const request = new AbortController();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const stop = setTimeout(() => {
      request.abort();
      clearTimeout(timer);
      setState("waiting");
    }, POLL_LIMIT_MS);

    async function check() {
      try {
        const result = await client.portal.paymentStatus.query(
          { invoiceId },
          { signal: request.signal },
        );
        if (request.signal.aborted) return;
        if (result !== "settling") {
          clearTimeout(stop);
          setState(result);
          if (result === "paid") router.refresh();
          return;
        }
      } catch {
        if (request.signal.aborted) return;
      }
      timer = setTimeout(() => {
        void check();
      }, POLL_INTERVAL_MS);
    }

    void check();
    return () => {
      request.abort();
      clearTimeout(timer);
      clearTimeout(stop);
    };
  }, [attempt, client, enabled, invoiceId, router]);

  return {
    state,
    retry: () => {
      setState("checking");
      setAttempt((value) => value + 1);
    },
  };
}
