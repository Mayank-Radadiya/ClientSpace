// src/app/(dashboard)/contracts/[contractId]/page.tsx
// Contract detail page — editor (draft) or read-only view (sent/signed).

import { createTRPCContext } from "@/lib/trpc/init";
import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { ContractDetailClient } from "./_components/ContractDetailClient";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ contractId: string }>;
}

export function generateMetadata(): Metadata {
  return {
    title: `Contract | ClientSpace`,
    description: "View and manage this contract.",
  };
}

export default async function ContractDetailPage({ params }: PageProps) {
  const { contractId } = await params;

  if (!contractId) notFound();

  const session = await createTRPCContext();
  return (
    <ContractDetailClient
      contractId={contractId}
      canManageContracts={
        session?.role === "owner" || session?.role === "admin"
      }
    />
  );
}
