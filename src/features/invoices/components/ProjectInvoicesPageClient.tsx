"use client";

import { InvoiceCollection } from "./InvoiceCollection";
import { CreateInvoiceDialog } from "./CreateInvoiceDialog";
import type { InvoiceListResult } from "../lib/invoice-list";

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

interface ProjectInvoicesPageClientProps {
  projectId: string;
  clientId: string;
  clients: Client[];
  projects: Project[];
  userRole: string;
  initialInvoices?: InvoiceListResult;
}

const CREATE_TRIGGER = "project-create-invoice-toolbar";

export function ProjectInvoicesPageClient({
  projectId,
  clientId,
  clients,
  projects,
  userRole,
  initialInvoices,
}: ProjectInvoicesPageClientProps) {
  const canCreate = userRole === "owner" || userRole === "admin";

  return (
    <div className="min-w-0 flex-1 space-y-6 p-4 md:p-8">
      <InvoiceCollection
        projectId={projectId}
        initialInvoices={initialInvoices}
        userRole={userRole}
        onCreateClick={
          canCreate
            ? () => document.getElementById(CREATE_TRIGGER)?.click()
            : undefined
        }
      >
        {canCreate && (
          <CreateInvoiceDialog
            clients={clients}
            projects={projects}
            defaultClientId={clientId}
            defaultProjectId={projectId}
            triggerId={CREATE_TRIGGER}
          />
        )}
      </InvoiceCollection>
    </div>
  );
}
