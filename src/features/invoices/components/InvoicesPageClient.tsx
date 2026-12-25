"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { InvoiceListResult } from "../lib/invoice-list";
import { InvoiceCollection } from "./InvoiceCollection";

export function InvoicesPageClient({
  userRole,
  initialInvoices,
}: {
  userRole: string;
  initialInvoices?: InvoiceListResult;
}) {
  const router = useRouter();
  const canCreate = userRole === "owner" || userRole === "admin";

  return (
    <InvoiceCollection
      userRole={userRole}
      initialInvoices={initialInvoices}
      onCreateClick={
        canCreate ? () => router.push("/invoices/create") : undefined
      }
    >
      {canCreate && (
        <Button asChild>
          <Link href="/invoices/create">
            <PlusIcon className="h-4 w-4" />
            Create invoice
          </Link>
        </Button>
      )}
    </InvoiceCollection>
  );
}
