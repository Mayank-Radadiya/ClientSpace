"use client";

import { useState, useMemo } from "react";
import { useForm } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { LayoutGrid, List, Plus, Search, User } from "lucide-react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";
import { Card } from "@/components/ui/card";
import {
  ContactDialog,
  contactFormSchema,
  type ContactFormValues,
  type LinkedClient,
} from "./ContactDialog";
import { ContactResults, type Contact } from "./ContactResults";
import { trpc, type RouterOutputs } from "@/trpc/client";

const CONTACT_SORT = {
  name: "Name",
  company: "Company",
  category: "Category",
  date: "Newest",
} as const;

const CATEGORIES = [
  { key: "all", label: "All contacts" },
  { key: "lead", label: "Leads" },
  { key: "vendor", label: "Vendors" },
  { key: "partner", label: "Partners" },
  { key: "other", label: "Others" },
] as const;

interface ContactsPageClientProps {
  clients: LinkedClient[];
  initialContacts: RouterOutputs["contacts"]["getAll"];
}

export function ContactsPageClient({
  clients,
  initialContacts,
}: ContactsPageClientProps) {
  const utils = trpc.useUtils();
  const [viewMode, setViewMode] = useState<"grid" | "list">("grid");
  const [search, setSearch] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<string>("all");
  const [sortBy, setSortBy] = useState<
    "name" | "company" | "category" | "date"
  >("name");
  const [isDialogOpen, setIsDialogOpen] = useState(false);
  const [editingContact, setEditingContact] = useState<Contact | null>(null);

  // tRPC Operations
  const {
    data: contactsList,
    isError,
    isFetching,
    refetch,
  } = trpc.contacts.getAll.useQuery(undefined, {
    initialData: initialContacts,
  });

  const createMutation = trpc.contacts.create.useMutation({
    onSuccess: () => {
      toast.success("Contact created successfully!");
      utils.contacts.getAll.invalidate();
      setIsDialogOpen(false);
    },
    onError: (err) => {
      toast.error(err.message || "Failed to create contact.");
    },
  });

  const updateMutation = trpc.contacts.update.useMutation({
    onSuccess: () => {
      toast.success("Contact updated successfully!");
      utils.contacts.getAll.invalidate();
      setIsDialogOpen(false);
    },
    onError: (err) => {
      toast.error(err.message || "Failed to update contact.");
    },
  });

  const deleteMutation = trpc.contacts.delete.useMutation({
    onSuccess: () => {
      toast.success("Contact deleted successfully!");
      utils.contacts.getAll.invalidate();
    },
    onError: (err) => {
      toast.error(err.message || "Failed to delete contact.");
    },
  });

  // React Hook Form
  const form = useForm<ContactFormValues>({
    resolver: zodResolver(contactFormSchema),
    defaultValues: {
      name: "",
      email: "",
      phone: "",
      company: "",
      category: "other",
      clientId: "",
    },
  });

  // Handle open dialog (create mode / edit mode)
  const openCreateModal = () => {
    setEditingContact(null);
    form.reset({
      name: "",
      email: "",
      phone: "",
      company: "",
      category: "other",
      clientId: "",
    });
    setIsDialogOpen(true);
  };

  const openEditModal = (contact: Contact) => {
    setEditingContact(contact);
    form.reset({
      name: contact.name,
      email: contact.email,
      phone: contact.phone || "",
      company: contact.company || "",
      category: contact.category,
      clientId: contact.clientId || "",
    });
    setIsDialogOpen(true);
  };

  const handleDelete = (id: string, name: string) => {
    if (confirm(`Are you sure you want to delete ${name}?`)) {
      deleteMutation.mutate({ id });
    }
  };

  const onSubmitForm = (values: ContactFormValues) => {
    const payload = {
      name: values.name,
      email: values.email,
      phone: values.phone || null,
      company: values.company || null,
      category: values.category,
      clientId: values.clientId || null,
    };

    if (editingContact) {
      updateMutation.mutate({
        id: editingContact.id,
        ...payload,
      });
    } else {
      createMutation.mutate(payload);
    }
  };

  // Filter & Sort Contacts
  const processedContacts = useMemo(() => {
    let list = [...(contactsList || [])];

    // Filter by category
    if (selectedCategory !== "all") {
      list = list.filter((c) => c.category === selectedCategory);
    }

    // Filter by search query
    if (search.trim()) {
      const q = search.toLowerCase();
      list = list.filter(
        (c) =>
          c.name.toLowerCase().includes(q) ||
          c.email.toLowerCase().includes(q) ||
          (c.company && c.company.toLowerCase().includes(q)) ||
          (c.phone && c.phone.includes(q)),
      );
    }

    // Sort
    list.sort((a, b) => {
      if (sortBy === "company") {
        return (a.company || "").localeCompare(b.company || "");
      }
      if (sortBy === "category") {
        return a.category.localeCompare(b.category);
      }
      if (sortBy === "date") {
        return (
          new Date(b.createdAt).getTime() - new Date(a.createdAt).getTime()
        );
      }
      return a.name.localeCompare(b.name);
    });

    return list;
  }, [contactsList, search, selectedCategory, sortBy]);

  const empty = contactsList.length === 0;
  return (
    <div className="@container mx-auto max-w-7xl space-y-4">
      <header className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight">
            Contact book
          </h1>
          <p className="text-muted-foreground mt-1 text-sm">
            Manage leads, vendors, partners and linked clients.
          </p>
        </div>
        <Button onClick={openCreateModal} className="pointer-coarse:min-h-11">
          <Plus aria-hidden="true" /> Add contact
        </Button>
      </header>

      <section
        aria-label="Contact filters"
        className="bg-card border-border space-y-3 rounded-(--radius-panel) border p-3"
      >
        <div className="flex flex-wrap items-center gap-2">
          <div className="relative min-w-0 flex-[1_1_12rem]">
            <Search
              className="text-muted-foreground pointer-events-none absolute top-1/2 left-3 z-10 size-4 -translate-y-1/2"
              aria-hidden="true"
            />
            <Input
              aria-label="Search contacts"
              type="search"
              placeholder="Search contacts…"
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              className="border-control bg-background pl-9 pointer-coarse:min-h-11"
            />
          </div>
          <Select
            value={sortBy}
            onValueChange={(value) => {
              if (
                value === "name" ||
                value === "company" ||
                value === "category" ||
                value === "date"
              )
                setSortBy(value);
            }}
          >
            <SelectTrigger
              aria-label="Sort contacts"
              className="border-control bg-background w-auto min-w-36 pointer-coarse:min-h-11"
            >
              {CONTACT_SORT[sortBy]}
            </SelectTrigger>
            <SelectContent>
              {Object.entries(CONTACT_SORT).map(([value, label]) => (
                <SelectItem key={value} value={value}>
                  {label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <div
            role="group"
            aria-label="Contact view"
            className="border-control flex gap-0.5 rounded-lg border p-0.5"
          >
            {(
              [
                { mode: "grid", label: "Grid view", icon: LayoutGrid },
                { mode: "list", label: "List view", icon: List },
              ] as const
            ).map(({ mode, label, icon: Icon }) => (
              <Button
                key={mode}
                variant="ghost"
                size="icon-sm"
                aria-label={label}
                aria-pressed={viewMode === mode}
                onClick={() => setViewMode(mode)}
                className="aria-pressed:bg-accent-blue-soft aria-pressed:text-accent-blue pointer-coarse:size-11"
              >
                <Icon aria-hidden="true" />
              </Button>
            ))}
          </div>
        </div>
        <div className="border-border flex flex-wrap items-center justify-between gap-2 border-t pt-2">
          <div
            role="group"
            aria-label="Contact category"
            className="flex flex-wrap gap-1"
          >
            {CATEGORIES.map(({ key, label }) => (
              <Button
                key={key}
                variant="ghost"
                size="sm"
                aria-pressed={selectedCategory === key}
                onClick={() => setSelectedCategory(key)}
                className="aria-pressed:bg-accent-blue-soft aria-pressed:text-accent-blue pointer-coarse:min-h-11"
              >
                {label}
              </Button>
            ))}
          </div>
          <span
            className="text-muted-foreground text-xs tabular-nums"
            aria-live="polite"
          >
            {processedContacts.length === contactsList.length
              ? contactsList.length
              : `${processedContacts.length} of ${contactsList.length}`}{" "}
            {contactsList.length === 1 ? "contact" : "contacts"}
          </span>
        </div>
      </section>

      {isError && (
        <Card className="flex-row flex-wrap items-center justify-between gap-3 p-4">
          <p role="alert" className="text-sm">
            Could not refresh contacts.
          </p>
          <Button
            variant="outline"
            onClick={() => void refetch()}
            disabled={isFetching}
          >
            {isFetching ? "Retrying…" : "Try again"}
          </Button>
        </Card>
      )}

      {processedContacts.length > 0 ? (
        <ContactResults
          contacts={processedContacts}
          view={viewMode}
          onEdit={openEditModal}
          onDelete={handleDelete}
        />
      ) : (
        !(isError && empty) && (
          <Card className="min-h-52 items-center justify-center p-6 text-center">
            <span className="bg-muted text-muted-foreground mb-3 rounded-lg p-2.5">
              {empty ? (
                <User className="size-5" aria-hidden="true" />
              ) : (
                <Search className="size-5" aria-hidden="true" />
              )}
            </span>
            <h2 className="font-semibold">
              {empty ? "No contacts yet" : "No matching contacts"}
            </h2>
            <p className="text-muted-foreground mt-1 text-sm">
              {empty
                ? "Contacts added to this workspace will appear here."
                : "Try another search or clear your filters."}
            </p>
            {empty ? (
              <Button
                className="mt-4 pointer-coarse:min-h-11"
                onClick={openCreateModal}
              >
                <Plus aria-hidden="true" /> Add first contact
              </Button>
            ) : (
              <Button
                variant="outline"
                className="mt-4 pointer-coarse:min-h-11"
                onClick={() => {
                  setSearch("");
                  setSelectedCategory("all");
                }}
              >
                Clear filters
              </Button>
            )}
          </Card>
        )
      )}

      <ContactDialog
        open={isDialogOpen}
        onOpenChange={setIsDialogOpen}
        editing={Boolean(editingContact)}
        clients={clients}
        form={form}
        onSubmit={onSubmitForm}
        saving={createMutation.isPending || updateMutation.isPending}
      />
    </div>
  );
}
