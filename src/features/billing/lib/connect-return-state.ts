import type { RouterOutputs } from "@/lib/trpc/client";

type ConnectStatus = RouterOutputs["billing"]["getConnectStatus"];

export function getConnectReturnState({
  refresh,
  checking,
  account,
}: {
  refresh: boolean;
  checking: boolean;
  account?: ConnectStatus;
}) {
  if (refresh) return "expired";
  if (checking) return "checking";
  if (!account?.connected) return "unconfirmed";
  if (account.chargesEnabled && account.payoutsEnabled) return "ready";
  return "pending";
}
