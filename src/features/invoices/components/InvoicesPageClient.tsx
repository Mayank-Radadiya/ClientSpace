"use client";

import Link from "next/link";
import { trpc } from "@/trpc/client";
import { PlusIcon } from "lucide-react";
import { Button } from "@/components/ui/button";
import type { InvoiceListResult } from "../lib/invoice-list";
import { InvoiceCollection } from "./InvoiceCollection";

export function InvoicesPageClient({
  userRole,
  initialPage,
}: {
  userRole: string;
  initialPage: InvoiceListResult | null;
}) {
  const invoices = initialPage?.items ?? null;
  const projects = trpc.projects.list.useQuery(
    { limit: 100 },
    { enabled: !!invoices?.some(({ projectId }) => projectId) },
  );
  const projectNames = new Map(
    projects.data?.items.map(({ id, name }) => [id, name]),
  );
  const canCreate = userRole === "owner" || userRole === "admin";

  return (
    <InvoiceCollection
      userRole={userRole}
      invoices={invoices}
      initialPage={initialPage}
      projectNames={projectNames}
    >
      {canCreate && (
        <>
          <Button
            variant="outline"
            className="px-2 pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            asChild
          >
            <Link href="/invoices/recurring">Recurring</Link>
          </Button>
          <Button
            className="pointer-coarse:min-h-11 pointer-coarse:min-w-11"
            asChild
          >
            <Link href="/invoices/create">
              <PlusIcon className="h-4 w-4" />
              New invoice
            </Link>
          </Button>
        </>
      )}
    </InvoiceCollection>
  );
}
