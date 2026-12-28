"use client";

import {
  useEffect,
  useId,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { z } from "zod";
import { useForm, useFieldArray, Controller, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { toast } from "sonner";
import { format, parseISO } from "date-fns";
import {
  PlusIcon,
  TrashIcon,
  Loader2,
  CalendarIcon,
  ChevronDownIcon,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { cn } from "@/lib/utils";
import { trpc } from "@/trpc/client";
import { invalidateInvoiceQueries } from "../lib/invalidate-invoice-queries";

import {
  CURRENCIES,
  type Currency,
  calculateTotals,
  lineTotalCents,
  createInvoiceSchema,
  type CreateInvoiceInput,
  formatCents,
} from "../schemas";
import { createInvoice, updateInvoice } from "../server/actions";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { InvoicePreview } from "./InvoicePreview";
import {
  INVOICE_DECIMAL_STEP,
  stepInvoiceQuantity,
  taxBasisPoints,
} from "../lib/invoice-form";

// ─── Types ────────────────────────────────────────────────────────────────────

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

interface InvoiceBuilderProps {
  clients: Client[];
  projects: Project[];
  defaultCurrency?: Currency;
  onSuccess?: (invoiceId: string) => void;
  onCancel?: () => void;
  previewOpen?: boolean;
  stackPreview?: boolean;
  setIsDirty?: (dirty: boolean) => void;
  invoiceId?: string;
  initialData?: CreateInvoiceInput;
  defaultClientId?: string;
  defaultProjectId?: string;
}

// ─── Default Values ───────────────────────────────────────────────────────────

const DEFAULT_ITEM = {
  description: "",
  quantity: 1,
  unitPriceCents: 0,
};

// ─── LocalStorage Autocomplete ────────────────────────────────────────────────
const HISTORY_KEY = "inv_desc_history";
const historySchema = z.array(
  z.object({ desc: z.string(), price: z.number() }),
);
type DescriptionHistory = z.infer<typeof historySchema>;

function subscribeToHistory(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function readStoredHistory() {
  try {
    return localStorage.getItem(HISTORY_KEY);
  } catch {
    return null;
  }
}

function useDescriptionHistory() {
  const stored = useSyncExternalStore(
    subscribeToHistory,
    readStoredHistory,
    () => null,
  );
  const [updatedHistory, setUpdatedHistory] =
    useState<DescriptionHistory | null>(null);
  const initialHistory = useMemo(() => {
    try {
      const result = historySchema.safeParse(stored ? JSON.parse(stored) : []);
      return result.success ? result.data : [];
    } catch {
      return [];
    }
  }, [stored]);
  const history = updatedHistory ?? initialHistory;

  function saveToHistory(items: CreateInvoiceInput["items"]) {
    let nextHistory = history;
    for (const { description, unitPriceCents } of items) {
      if (!description.trim()) continue;
      nextHistory = [
        { desc: description, price: unitPriceCents },
        ...nextHistory.filter((item) => item.desc !== description),
      ].slice(0, 10);
    }

    if (nextHistory === history) return;
    try {
      localStorage.setItem(HISTORY_KEY, JSON.stringify(nextHistory));
    } catch {
      // Autocomplete remains available in the current builder.
    }
    setUpdatedHistory(nextHistory);
  }

  return { history, saveToHistory };
}

// ─── Helper: Field error message ─────────────────────────────────────────────

function FieldError({ message }: { message?: string }) {
  if (!message) return null;
  return <p className="text-destructive mt-1 text-xs">{message}</p>;
}

// ─── Client Schema for both Edit and Create Form ──────────────────────────────
const clientInvoiceSchema = createInvoiceSchema.safeExtend({
  clientId: z.uuid("Select a client"),
});

// ─── Component ────────────────────────────────────────────────────────────────

export function InvoiceBuilder({
  clients,
  projects,
  defaultCurrency = "USD",
  onSuccess,
  onCancel,
  previewOpen = false,
  stackPreview = false,
  setIsDirty,
  invoiceId,
  initialData,
  defaultClientId = "",
  defaultProjectId = "",
}: InvoiceBuilderProps) {
  const utils = trpc.useUtils();
  const router = useRouter();
  const formId = useId();
  const formRef = useRef<HTMLFormElement>(null);
  const saving = useRef(false);
  const [dueDateOpen, setDueDateOpen] = useState(false);
  const [notesExpanded, setNotesExpanded] = useState(!!initialData?.notes);
  const { history, saveToHistory } = useDescriptionHistory();

  const defaultValues = initialData ?? {
    clientId: defaultClientId,
    projectId: defaultProjectId,
    currency: defaultCurrency,
    taxRateBasisPoints: 0,
    notes: "",
    items: [{ ...DEFAULT_ITEM }],
  };

  const {
    register,
    control,
    handleSubmit,
    getValues,
    reset,
    setValue,
    setError,
    formState: { errors, isDirty, isSubmitting },
  } = useForm<CreateInvoiceInput>({
    resolver: zodResolver(clientInvoiceSchema),
    defaultValues,
  });

  const { fields, append, remove } = useFieldArray({
    control,
    name: "items",
  });

  useEffect(() => {
    setIsDirty?.(isDirty);
  }, [isDirty, setIsDirty]);

  // ── Keyboard Shortcuts ──────────────────────────────────────────
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (
        e.defaultPrevented ||
        e.repeat ||
        e.altKey ||
        e.shiftKey ||
        !(e.metaKey || e.ctrlKey)
      )
        return;
      const save =
        e.key === "Enter" || (!invoiceId && e.key.toLowerCase() === "d");
      if (!save || !formRef.current) return;
      e.preventDefault();
      if (!saving.current) formRef.current.requestSubmit();
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [invoiceId]);

  // ── Live Preview Data ─────────────────────────────────────────────

  const [
    watchedItems,
    watchedTax,
    watchedCurrency,
    watchedClientId,
    watchedProjectId,
    watchedDueDate,
    watchedNotes,
  ] = useWatch({
    control,
    name: [
      "items",
      "taxRateBasisPoints",
      "currency",
      "clientId",
      "projectId",
      "dueDate",
      "notes",
    ] as const,
  });

  useEffect(() => {
    const id = window.requestAnimationFrame(() => {
      const trigger = document.getElementById("clientId");
      trigger?.focus();
    });
    return () => window.cancelAnimationFrame(id);
  }, []);

  const availableProjects = useMemo(
    () =>
      watchedClientId
        ? projects.filter((project) => project.clientId === watchedClientId)
        : projects,
    [projects, watchedClientId],
  );

  const selectedClientLabel = useMemo(() => {
    if (!watchedClientId) return "";
    const selectedClient = clients.find(
      (client) => client.id === watchedClientId,
    );
    if (!selectedClient) return "";
    return (
      selectedClient.companyName ??
      selectedClient.contactName ??
      selectedClient.email ??
      "Unnamed client"
    );
  }, [clients, watchedClientId]);

  const selectedProjectLabel = useMemo(() => {
    if (!watchedProjectId) return "";
    return (
      projects.find((project) => project.id === watchedProjectId)?.name ?? ""
    );
  }, [projects, watchedProjectId]);

  const safeItems = (watchedItems ?? []).map((item) => ({
    description: item?.description ?? "",
    quantity: Number(item?.quantity) || 0,
    unitPriceCents: Number(item?.unitPriceCents) || 0,
  }));

  const totals = calculateTotals(safeItems, Number(watchedTax) || 0);

  // ── Submit ────────────────────────────────────────────────────────

  const onSubmit = async (data: CreateInvoiceInput) => {
    if (saving.current) return;
    saving.current = true;

    try {
      const normalized = { ...data, projectId: data.projectId || undefined };
      const result = invoiceId
        ? await updateInvoice({ ...normalized, id: invoiceId })
        : await createInvoice(normalized);

      if (!result.success || !result.data) {
        toast.error(result.error ?? "Failed to save invoice.");
        for (const [field, messages] of Object.entries(
          result.fieldErrors ?? {},
        )) {
          setError(field as keyof CreateInvoiceInput, {
            message: messages?.[0] ?? "Invalid value",
          });
        }
        return;
      }

      saveToHistory(normalized.items);
      await invalidateInvoiceQueries(utils, invoiceId);
      toast.success(
        invoiceId
          ? `Invoice ${result.data.formattedNumber} updated.`
          : `Draft ${result.data.formattedNumber} saved.`,
      );
      reset(invoiceId ? data : defaultValues);
      setIsDirty?.(false);
      onSuccess?.(result.data.invoiceId);
      router.refresh();
    } catch {
      toast.error("Could not save the invoice. Please try again.");
    } finally {
      saving.current = false;
    }
  };

  const taxPercent = ((Number(watchedTax) || 0) / 100).toFixed(2);

  return (
    <>
      <div className="@container w-full min-w-0 flex-1 pointer-coarse:[&_button]:min-h-11 pointer-coarse:[&_button]:min-w-11">
        <form
          onSubmit={(event) => {
            void handleSubmit(onSubmit, () =>
              toast.error("Review the highlighted fields and try again."),
            )(event);
          }}
          className="flex min-w-0 flex-col"
          id={formId}
          ref={formRef}
        >
          <div className="divide-border divide-y px-4 sm:px-6">
            <section className="py-5">
              <h3 className="mb-4 text-base font-semibold">Details</h3>

              <div className="grid grid-cols-1 items-start gap-4 @min-[390px]:grid-cols-2">
                <div className="space-y-1.5">
                  <Label htmlFor="clientId">Client (required)</Label>
                  <Controller
                    control={control}
                    name="clientId"
                    render={({ field }) => (
                      <Select
                        onValueChange={(value) => {
                          field.onChange(value);
                          const currentProject = getValues("projectId");
                          if (
                            currentProject &&
                            !projects.some(
                              (project) =>
                                project.id === currentProject &&
                                project.clientId === value,
                            )
                          ) {
                            setValue("projectId", "");
                          }
                        }}
                        value={field.value}
                      >
                        <SelectTrigger
                          id="clientId"
                          aria-label="Client"
                          aria-invalid={!!errors.clientId}
                          className="bg-background w-full min-w-0 rounded-lg pointer-coarse:min-h-11"
                        >
                          <span
                            className={cn(
                              "block flex-1 truncate pr-2 text-left text-sm",
                              !selectedClientLabel && "text-muted-foreground",
                            )}
                          >
                            {selectedClientLabel || "Select client"}
                          </span>
                        </SelectTrigger>
                        <SelectContent className="border-border bg-popover w-(--anchor-width) max-w-(--anchor-width) shadow-(--shadow-popover)">
                          {clients.length === 0 ? (
                            <SelectItem value="_none" disabled>
                              No clients found
                            </SelectItem>
                          ) : (
                            clients.map((c) => {
                              const label =
                                c.companyName ??
                                c.contactName ??
                                "Unnamed client";
                              return (
                                <SelectItem
                                  key={c.id}
                                  value={c.id}
                                  className="pointer-coarse:min-h-11"
                                >
                                  <span className="block truncate text-sm">
                                    {`${label} (${c.email})`}
                                  </span>
                                </SelectItem>
                              );
                            })
                          )}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  <FieldError message={errors.clientId?.message} />
                  <Link
                    href="/clients"
                    className="text-link inline-flex items-center rounded-sm text-sm underline-offset-4 hover:underline pointer-coarse:min-h-11"
                  >
                    Add a client
                  </Link>
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="projectId">Project (optional)</Label>
                  <Controller
                    control={control}
                    name="projectId"
                    render={({ field }) => (
                      <Select
                        disabled={!watchedClientId}
                        onValueChange={(value) =>
                          field.onChange(value === "__none" ? "" : value)
                        }
                        value={field.value || "__none"}
                      >
                        <SelectTrigger
                          id="projectId"
                          aria-label="Project"
                          className="bg-background w-full min-w-0 rounded-lg disabled:opacity-50 pointer-coarse:min-h-11"
                        >
                          <span
                            className={cn(
                              "block flex-1 truncate pr-2 text-left text-sm",
                              !selectedProjectLabel && "text-muted-foreground",
                            )}
                          >
                            {selectedProjectLabel || "Select project"}
                          </span>
                        </SelectTrigger>
                        <SelectContent className="border-border bg-popover w-(--anchor-width) max-w-(--anchor-width) shadow-(--shadow-popover)">
                          <SelectItem
                            value="__none"
                            className="text-sm pointer-coarse:min-h-11"
                          >
                            No project
                          </SelectItem>
                          {availableProjects.map((project) => (
                            <SelectItem
                              key={project.id}
                              value={project.id}
                              className="text-sm pointer-coarse:min-h-11"
                            >
                              <span className="block truncate">
                                {project.name}
                              </span>
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  <FieldError message={errors.projectId?.message} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="currency">Currency</Label>
                  <Controller
                    control={control}
                    name="currency"
                    render={({ field }) => (
                      <Select
                        onValueChange={field.onChange}
                        value={field.value}
                      >
                        <SelectTrigger
                          id="currency"
                          aria-label="Currency"
                          className="bg-background w-full min-w-0 rounded-lg pointer-coarse:min-h-11"
                        >
                          <SelectValue />
                        </SelectTrigger>
                        <SelectContent className="border-border bg-popover text-sm shadow-(--shadow-popover)">
                          {CURRENCIES.map((c) => (
                            <SelectItem
                              key={c}
                              value={c}
                              className="pointer-coarse:min-h-11"
                            >
                              {c === "USD"
                                ? "🇺🇸 USD"
                                : c === "EUR"
                                  ? "🇪🇺 EUR"
                                  : c === "GBP"
                                    ? "🇬🇧 GBP"
                                    : c}
                            </SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    )}
                  />
                  <FieldError message={errors.currency?.message} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="dueDate">Due date</Label>
                  <Controller
                    control={control}
                    name="dueDate"
                    render={({ field }) => {
                      const dateValue = field.value
                        ? parseISO(field.value)
                        : undefined;
                      return (
                        <Popover
                          open={dueDateOpen}
                          onOpenChange={setDueDateOpen}
                        >
                          <PopoverTrigger
                            id="dueDate"
                            className={cn(
                              "border-control bg-background hover:border-accent-blue focus-visible:outline-ring flex h-8 w-full items-center rounded-lg border px-2.5 text-sm tabular-nums focus-visible:outline-2 focus-visible:outline-offset-2 pointer-coarse:min-h-11",
                              !dateValue && "text-muted-foreground",
                            )}
                          >
                            <CalendarIcon className="mr-3 h-4 w-4 opacity-70" />
                            {dateValue
                              ? format(dateValue, "MMM d, yyyy")
                              : "Select date"}
                          </PopoverTrigger>
                          <PopoverContent
                            className="border-border bg-popover w-auto p-0 shadow-(--shadow-popover)"
                            align="start"
                          >
                            <Calendar
                              className="pointer-coarse:[--cell-size:--spacing(11)]"
                              mode="single"
                              selected={dateValue}
                              onSelect={(date) => {
                                field.onChange(
                                  date ? format(date, "yyyy-MM-dd") : undefined,
                                );
                                setDueDateOpen(false);
                              }}
                            />
                            <div className="border-border flex justify-center gap-2 border-t p-2">
                              {[15, 30, 60].map((days) => (
                                <Button
                                  key={days}
                                  type="button"
                                  variant="outline"
                                  size="sm"
                                  className="border-control tabular-nums pointer-coarse:min-h-11 pointer-coarse:min-w-11"
                                  onClick={() => {
                                    const d = new Date();
                                    d.setDate(d.getDate() + days);
                                    field.onChange(format(d, "yyyy-MM-dd"));
                                    setDueDateOpen(false);
                                  }}
                                >
                                  Net {days}
                                </Button>
                              ))}
                            </div>
                          </PopoverContent>
                        </Popover>
                      );
                    }}
                  />
                  <FieldError message={errors.dueDate?.message} />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor="taxRate">Tax rate</Label>
                  <Controller
                    control={control}
                    name="taxRateBasisPoints"
                    render={({ field }) => (
                      <div className="relative w-full">
                        <Input
                          id="taxRate"
                          type="number"
                          step={INVOICE_DECIMAL_STEP}
                          min="0"
                          max="100"
                          placeholder="0"
                          className="no-spinners rounded-lg [&_input]:pr-8 [&_input]:text-right [&_input]:tabular-nums pointer-coarse:[&_input]:min-h-11"
                          value={
                            !field.value || field.value === 0
                              ? ""
                              : (Number(field.value) / 100).toString()
                          }
                          onChange={(event) =>
                            field.onChange(taxBasisPoints(event.target.value))
                          }
                        />
                        <span className="text-muted-foreground absolute top-1/2 right-3 -translate-y-1/2 text-sm">
                          %
                        </span>
                      </div>
                    )}
                  />
                  <FieldError message={errors.taxRateBasisPoints?.message} />
                </div>
              </div>
            </section>

            <section className="py-5">
              <div className="mb-4 flex items-center justify-between">
                <h3 className="text-base font-semibold">Line items</h3>
                <span className="text-muted-foreground text-xs">
                  {fields.length} {fields.length === 1 ? "item" : "items"}
                </span>
              </div>

              <div className="border-border text-muted-foreground hidden grid-cols-[minmax(0,1fr)_9rem_6rem_minmax(6rem,auto)_2.75rem] gap-2 border-b px-3 pb-2 text-xs @min-[640px]:grid">
                <span>Description</span>
                <span className="text-center">Qty</span>
                <span className="text-right">Unit price</span>
                <span className="text-right">Total</span>
                <span />
              </div>

              <div className="mt-3 space-y-3">
                {fields.map((field, idx) => {
                  const qty = Number(watchedItems?.[idx]?.quantity) || 0;
                  const price =
                    Number(watchedItems?.[idx]?.unitPriceCents) || 0;
                  const lineTotal = lineTotalCents(qty, price);

                  return (
                    <div
                      key={field.id}
                      className="border-border bg-background focus-within:border-border-strong grid min-w-0 grid-cols-2 items-start gap-2 rounded-lg border p-3 @min-[640px]:grid-cols-[minmax(0,1fr)_9rem_6rem_minmax(6rem,auto)_2.75rem]"
                    >
                      {/* Description with Autocomplete */}
                      <div className="relative col-span-2 min-w-0 @min-[640px]:col-span-1">
                        <Label className="text-muted-foreground mb-1.5 @min-[640px]:hidden">
                          Description
                        </Label>
                        <Input
                          placeholder="Service or item description"
                          aria-label={`Item ${idx + 1} description`}
                          {...register(`items.${idx}.description`)}
                          className="h-9 rounded-lg pointer-coarse:h-auto pointer-coarse:[&_input]:min-h-11"
                          list={`desc-history-${idx}`}
                          autoComplete="off"
                        />
                        <datalist id={`desc-history-${idx}`}>
                          {history.map((h, i) => (
                            <option key={i} value={h.desc} />
                          ))}
                        </datalist>
                        <FieldError
                          message={errors.items?.[idx]?.description?.message}
                        />
                      </div>

                      {/* Qty with Custom Stepper */}
                      <div>
                        <Label className="text-muted-foreground mb-1.5 @min-[640px]:hidden">
                          Quantity
                        </Label>
                        <Controller
                          control={control}
                          name={`items.${idx}.quantity`}
                          render={({ field: f }) => (
                            <div className="border-control bg-background focus-within:border-ring flex h-9 items-center rounded-lg border pointer-coarse:min-h-11">
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="text-muted-foreground size-8 shrink-0 pointer-coarse:size-11"
                                aria-label={`Decrease quantity for item ${idx + 1}`}
                                onClick={() =>
                                  f.onChange(stepInvoiceQuantity(f.value, -1))
                                }
                              >
                                −
                              </Button>
                              <input
                                type="number"
                                step={INVOICE_DECIMAL_STEP}
                                min={INVOICE_DECIMAL_STEP}
                                inputMode="decimal"
                                aria-label={`Item ${idx + 1} quantity`}
                                className="no-spinners focus-visible:outline-ring h-full w-full min-w-0 flex-1 appearance-none rounded-sm border-none bg-transparent p-0 text-center text-sm tabular-nums focus-visible:outline-2"
                                value={f.value === 0 ? "" : f.value}
                                onChange={(e) => {
                                  const val = parseFloat(e.target.value);
                                  f.onChange(isNaN(val) ? 0 : val);
                                }}
                              />
                              <Button
                                type="button"
                                variant="ghost"
                                size="icon"
                                className="text-muted-foreground size-8 shrink-0 pointer-coarse:size-11"
                                aria-label={`Increase quantity for item ${idx + 1}`}
                                onClick={() =>
                                  f.onChange(stepInvoiceQuantity(f.value, 1))
                                }
                              >
                                +
                              </Button>
                            </div>
                          )}
                        />
                        <FieldError
                          message={errors.items?.[idx]?.quantity?.message}
                        />
                      </div>

                      {/* Unit price */}
                      <div>
                        <Label className="text-muted-foreground mb-1.5 @min-[640px]:hidden">
                          Unit price
                        </Label>
                        <Controller
                          control={control}
                          name={`items.${idx}.unitPriceCents`}
                          render={({ field: f }) => (
                            <div className="relative">
                              <Input
                                type="number"
                                step="0.01"
                                min="0"
                                placeholder="0.00"
                                aria-label={`Item ${idx + 1} unit price in ${watchedCurrency}`}
                                className="no-spinners h-9 rounded-lg pointer-coarse:h-auto [&_input]:text-right [&_input]:tabular-nums pointer-coarse:[&_input]:min-h-11"
                                value={
                                  f.value === 0
                                    ? ""
                                    : (f.value / 100).toString()
                                }
                                onChange={(e) => {
                                  const dollars = parseFloat(e.target.value);
                                  f.onChange(
                                    isNaN(dollars)
                                      ? 0
                                      : Math.round(dollars * 100),
                                  );
                                }}
                              />
                            </div>
                          )}
                        />
                        <FieldError
                          message={errors.items?.[idx]?.unitPriceCents?.message}
                        />
                      </div>

                      {/* Total */}
                      <div className="flex min-h-9 min-w-0 flex-wrap items-center gap-x-2 @min-[640px]:justify-end">
                        <span className="text-muted-foreground text-xs @min-[640px]:hidden">
                          Total
                        </span>
                        <span className="text-sm font-medium tabular-nums">
                          {formatCents(lineTotal, watchedCurrency)}
                        </span>
                      </div>

                      {/* Remove Button */}
                      <div className="flex justify-end">
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="text-muted-foreground hover:bg-danger-soft hover:text-danger"
                          onClick={() => remove(idx)}
                          disabled={fields.length === 1}
                          aria-label={`Remove item ${idx + 1}`}
                        >
                          <TrashIcon />
                        </Button>
                      </div>
                    </div>
                  );
                })}
              </div>

              <FieldError
                message={errors.items?.root?.message ?? errors.items?.message}
              />
              {fields.length < 50 && (
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => append({ ...DEFAULT_ITEM })}
                  className="border-control text-link hover:border-accent-blue mt-3"
                >
                  <PlusIcon className="h-4 w-4 stroke-[1.5px]" />
                  Add line item
                </Button>
              )}
            </section>

            <section className="py-5">
              <Button
                type="button"
                variant="ghost"
                className="w-full justify-between px-2"
                aria-expanded={notesExpanded}
                aria-controls={`${formId}-notes`}
                onClick={() => setNotesExpanded(!notesExpanded)}
              >
                <span>Notes</span>
                <ChevronDownIcon
                  aria-hidden="true"
                  className={cn(
                    "motion-safe:transition-transform motion-safe:duration-(--duration-fast) motion-safe:ease-(--ease-out-quart)",
                    notesExpanded && "rotate-180",
                  )}
                />
              </Button>
              <div
                id={`${formId}-notes`}
                hidden={!notesExpanded}
                className="mt-3"
              >
                <div className="relative">
                  <Textarea
                    aria-label="Invoice notes"
                    placeholder="Add payment terms, references, or delivery details…"
                    maxLength={500}
                    rows={5}
                    className="border-control bg-background text-foreground min-h-[120px] resize-y rounded-lg p-4 pb-8 text-sm pointer-coarse:min-h-11"
                    {...register("notes")}
                  />
                  <span className="text-muted-foreground absolute right-4 bottom-3 text-xs tabular-nums">
                    {watchedNotes?.length || 0} / 500
                  </span>
                </div>
              </div>
            </section>
          </div>

          <div className="border-border border-t p-4 sm:p-6">
            <dl className="border-border bg-background ml-auto grid w-full max-w-xs grid-cols-[minmax(0,1fr)_auto] gap-x-3 gap-y-2 rounded-(--radius-panel) border p-4 text-sm tabular-nums">
              <dt className="text-muted-foreground">Subtotal</dt>
              <dd className="text-right">
                {formatCents(totals.subtotal, watchedCurrency)}
              </dd>
              <dt className="text-muted-foreground">Tax ({taxPercent}%)</dt>
              <dd className="text-right">
                {formatCents(totals.tax, watchedCurrency)}
              </dd>
              <div className="border-border col-span-2 flex flex-wrap items-baseline justify-between gap-2 border-t pt-2 font-semibold">
                <dt>Total</dt>
                <dd className="text-xl">
                  {formatCents(totals.total, watchedCurrency)}
                </dd>
              </div>
            </dl>
          </div>
        </form>

        <div className="border-border bg-card flex flex-wrap justify-end gap-2 border-t p-4 sm:px-6">
          <Button
            type="button"
            variant="outline"
            className="border-control"
            onClick={onCancel}
            disabled={isSubmitting}
          >
            Cancel
          </Button>
          <Button type="submit" form={formId} disabled={isSubmitting}>
            {isSubmitting && (
              <Loader2 className="animate-spin motion-reduce:animate-none" />
            )}
            {isSubmitting
              ? "Saving…"
              : invoiceId
                ? "Save changes"
                : "Save draft"}
          </Button>
        </div>
      </div>

      {previewOpen && (
        <div
          className={cn(
            "bg-muted/35 border-border min-w-0",
            stackPreview
              ? "border-t lg:w-2/5 lg:shrink-0 lg:border-t-0 lg:border-l"
              : "hidden md:block md:w-2/5 md:shrink-0 md:border-l",
          )}
        >
          <InvoicePreview
            data={{
              items: safeItems,
              taxRateBasisPoints: watchedTax,
              currency: watchedCurrency,
              clientId: watchedClientId,
              dueDate: watchedDueDate,
              notes: watchedNotes,
            }}
            clients={clients}
          />
        </div>
      )}
    </>
  );
}
