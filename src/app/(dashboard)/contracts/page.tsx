// src/app/(dashboard)/contracts/page.tsx
// Contracts list page — agency dashboard.

import { createTRPCContext } from "@/lib/trpc/init";
import type { Metadata } from "next";
import { ContractsPageClient } from "./_components/ContractsPageClient";

export const metadata: Metadata = {
  title: "Contracts | ClientSpace",
  description:
    "Manage client contracts, e-signing requests, and signed documents.",
};

export const dynamic = "force-dynamic";

export default async function ContractsPage() {
  const session = await createTRPCContext();
  return (
    <ContractsPageClient
      canManageContracts={
        session?.role === "owner" || session?.role === "admin"
      }
    />
  );
}
