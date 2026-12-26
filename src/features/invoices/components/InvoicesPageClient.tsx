"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { ListedInvoice } from "../lib/invoice-list";
import { InvoiceCollection } from "./InvoiceCollection";

export function InvoicesPageClient({
  userRole,
  invoices,
}: {
  userRole: string;
  invoices: ListedInvoice[] | null;
}) {
  const router = useRouter();
  const canCreate = userRole === "owner" || userRole === "admin";

  return (
    <InvoiceCollection
      userRole={userRole}
      invoices={invoices}
      onCreateClick={
        canCreate ? () => router.push("/invoices/create") : undefined
      }
    >
      {canCreate && (
        <>
          <Button variant="ghost" asChild>
            <Link href="/invoices/recurring">Recurring</Link>
          </Button>
          <Button asChild>
            <Link href="/invoices/create">
              <PlusIcon className="h-4 w-4" />
              Create invoice
            </Link>
          </Button>
        </>
      )}
    </InvoiceCollection>
  );
}
