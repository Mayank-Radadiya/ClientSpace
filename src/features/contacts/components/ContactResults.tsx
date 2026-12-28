import {
  Copy,
  Link2,
  Mail,
  MoreHorizontal,
  Pencil,
  Phone,
  Trash2,
} from "lucide-react";
import { toast } from "sonner";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { cn } from "@/lib/utils";
import type { RouterOutputs } from "@/trpc/client";

export type Contact = RouterOutputs["contacts"]["getAll"][number];

const categoryStyles = {
  lead: "bg-warning-soft text-warning",
  vendor: "bg-muted text-info",
  partner: "bg-success-soft text-success",
  other: "bg-muted text-muted-foreground",
};

function CategoryBadge({ category }: { category: Contact["category"] }) {
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full px-2 py-0.5 text-xs font-medium whitespace-nowrap capitalize",
        categoryStyles[category],
      )}
    >
      <span
        className="size-1.5 shrink-0 rounded-full bg-current"
        aria-hidden="true"
      />
      {category}
    </span>
  );
}

function ContactIdentity({
  contact,
  showCompany,
}: {
  contact: Contact;
  showCompany?: boolean;
}) {
  const initials = contact.name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((part) => part[0])
    .join("")
    .toUpperCase();
  return (
    <div className="flex min-w-0 items-center gap-3">
      <span
        className="bg-accent-blue-soft text-accent-blue border-border grid size-10 shrink-0 place-items-center rounded-lg border text-xs font-semibold"
        aria-hidden="true"
      >
        {initials}
      </span>
      <div className="min-w-0">
        <p className="truncate text-sm font-semibold" title={contact.name}>
          {contact.name}
        </p>
        {showCompany && contact.company && (
          <p
            className="text-muted-foreground truncate text-xs"
            title={contact.company}
          >
            {contact.company}
          </p>
        )}
      </div>
    </div>
  );
}

function linkedClientName(contact: Contact) {
  return (
    contact.client?.companyName ||
    contact.client?.contactName ||
    contact.client?.email
  );
}

function ContactEmail({
  contact,
  showIcon,
}: {
  contact: Contact;
  showIcon?: boolean;
}) {
  async function copyEmail() {
    try {
      await navigator.clipboard.writeText(contact.email);
      toast.success("Email copied.");
    } catch {
      toast.error("Could not copy email.");
    }
  }

  return (
    <div className="flex min-w-0 items-center gap-1">
      <a
        className="text-link flex min-w-0 items-center gap-2 rounded-sm hover:underline pointer-coarse:min-h-11"
        href={`mailto:${contact.email}`}
      >
        {showIcon && (
          <Mail
            className="text-muted-foreground size-3.5 shrink-0"
            aria-hidden="true"
          />
        )}
        <span className="min-w-0 wrap-anywhere">{contact.email}</span>
      </a>
      <Button
        type="button"
        variant="ghost"
        size="icon-sm"
        className="text-muted-foreground shrink-0 pointer-coarse:size-11"
        aria-label={`Copy email for ${contact.name}`}
        onClick={() => void copyEmail()}
      >
        <Copy aria-hidden="true" />
      </Button>
    </div>
  );
}

export function ContactResults({
  contacts,
  view,
  onEdit,
  onDelete,
}: {
  contacts: Contact[];
  view: "grid" | "list";
  onEdit: (contact: Contact) => void;
  onDelete: (id: string, name: string) => void;
}) {
  return (
    <>
      <div
        className={cn(
          "grid grid-cols-[repeat(auto-fill,minmax(min(100%,17rem),1fr))] gap-3",
          view === "list" && "@3xl:hidden",
        )}
      >
        {contacts.map((contact) => (
          <Card key={contact.id} className="p-4">
            <div className="flex items-start justify-between gap-2">
              <ContactIdentity contact={contact} showCompany />
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    variant="ghost"
                    size="icon-sm"
                    aria-label={`Actions for ${contact.name}`}
                    className="text-muted-foreground -mt-1 -mr-2 pointer-coarse:size-11"
                  >
                    <MoreHorizontal aria-hidden="true" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  <DropdownMenuItem onSelect={() => onEdit(contact)}>
                    <Pencil aria-hidden="true" /> Edit
                  </DropdownMenuItem>
                  <DropdownMenuSeparator />
                  <DropdownMenuItem
                    variant="destructive"
                    onSelect={() => onDelete(contact.id, contact.name)}
                  >
                    <Trash2 aria-hidden="true" /> Delete
                  </DropdownMenuItem>
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
            <div className="mt-3 flex min-w-0 flex-wrap items-center gap-2">
              <CategoryBadge category={contact.category} />
              {contact.client && (
                <span className="text-muted-foreground flex min-w-0 items-center gap-1.5 text-xs">
                  <Link2 className="size-3.5 shrink-0" aria-hidden="true" />
                  <span className="min-w-0 wrap-anywhere">
                    {linkedClientName(contact)}
                  </span>
                </span>
              )}
            </div>
            <div className="border-border mt-3 space-y-1 border-t pt-2 text-sm">
              <ContactEmail contact={contact} showIcon />
              {contact.phone && (
                <a
                  className="text-link flex items-center gap-2 rounded-sm tabular-nums hover:underline pointer-coarse:min-h-11"
                  href={`tel:${contact.phone}`}
                >
                  <Phone
                    className="text-muted-foreground size-3.5 shrink-0"
                    aria-hidden="true"
                  />
                  {contact.phone}
                </a>
              )}
            </div>
          </Card>
        ))}
      </div>
      {view === "list" && (
        <div className="bg-card border-border hidden overflow-x-auto rounded-(--radius-panel) border shadow-(--shadow-panel) @3xl:block">
          <table className="w-full text-left text-sm">
            <thead className="bg-muted/60 text-muted-foreground border-border border-b text-xs">
              <tr>
                {[
                  "Name",
                  "Company",
                  "Email",
                  "Phone",
                  "Category",
                  "Linked client",
                  "Actions",
                ].map((header) => (
                  <th
                    key={header}
                    scope="col"
                    className="px-3 py-3 font-medium last:text-right"
                  >
                    {header}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody className="divide-border divide-y">
              {contacts.map((contact) => (
                <tr
                  key={contact.id}
                  className="transition-control hover:bg-muted/60"
                >
                  <td className="max-w-52 px-3 py-2.5">
                    <ContactIdentity contact={contact} />
                  </td>
                  <td className="text-muted-foreground max-w-44 px-3 py-2.5 break-words">
                    {contact.company || "—"}
                  </td>
                  <td className="max-w-56 px-3 py-2.5">
                    <ContactEmail contact={contact} />
                  </td>
                  <td className="text-muted-foreground px-3 py-2.5 whitespace-nowrap tabular-nums">
                    {contact.phone || "—"}
                  </td>
                  <td className="px-3 py-2.5">
                    <CategoryBadge category={contact.category} />
                  </td>
                  <td className="text-muted-foreground max-w-44 px-3 py-2.5 wrap-anywhere">
                    {linkedClientName(contact) || "—"}
                  </td>
                  <td className="px-3 py-2.5">
                    <div className="flex justify-end">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Edit ${contact.name}`}
                        onClick={() => onEdit(contact)}
                        className="pointer-coarse:size-11"
                      >
                        <Pencil aria-hidden="true" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label={`Delete ${contact.name}`}
                        onClick={() => onDelete(contact.id, contact.name)}
                        className="text-(--danger) pointer-coarse:size-11"
                      >
                        <Trash2 aria-hidden="true" />
                      </Button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </>
  );
}
