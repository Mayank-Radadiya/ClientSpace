"use client";

import { useRouter } from "next/navigation";
import { InvoiceBuilder } from "@/features/invoices/components/InvoiceBuilder";
import { ArrowLeft } from "lucide-react";
import Link from "next/link";

interface Client {
  id: string;
  companyName: string | null;
  contactName: string | null;
  email: string;
}

interface Project {
  id: string;
  clientId: string;
  name: string;
}

export function InvoiceCreateClient({
  clients,
  projects,
  defaultClientId,
  defaultProjectId,
}: {
  clients: Client[];
  projects: Project[];
  defaultClientId?: string;
  defaultProjectId?: string;
}) {
  const router = useRouter();

  return (
    <div className="mx-auto w-full max-w-7xl min-w-0 space-y-4">
      <header className="space-y-2">
        <Link
          href="/invoices"
          className="text-link inline-flex items-center gap-1.5 rounded-sm text-sm underline-offset-4 hover:underline pointer-coarse:min-h-11"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          Invoices
        </Link>
        <h1 className="text-2xl font-semibold tracking-tight">
          Create invoice
        </h1>
        <p className="text-muted-foreground text-sm">
          Save a draft to review before marking it as sent.
        </p>
      </header>
      <div className="border-border bg-card flex min-w-0 flex-col overflow-hidden rounded-(--radius-panel) border shadow-(--shadow-panel) lg:flex-row">
        <InvoiceBuilder
          key={`${defaultClientId ?? ""}:${defaultProjectId ?? ""}`}
          clients={clients}
          projects={projects}
          defaultClientId={defaultClientId}
          defaultProjectId={defaultProjectId}
          previewOpen
          stackPreview
          onSuccess={() => router.push("/invoices")}
          onCancel={() => router.push("/invoices")}
        />
      </div>
    </div>
  );
}
