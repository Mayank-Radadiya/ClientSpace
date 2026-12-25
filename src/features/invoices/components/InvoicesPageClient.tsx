"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import { InvoiceCollection } from "./InvoiceCollection";

export function InvoicesPageClient({ userRole }: { userRole: string }) {
  const router = useRouter();
  const canCreate = userRole === "owner" || userRole === "admin";

  return (
    <InvoiceCollection
      userRole={userRole}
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
