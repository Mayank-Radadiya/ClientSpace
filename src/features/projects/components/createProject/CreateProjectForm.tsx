"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { useForm, useWatch } from "react-hook-form";
import { zodResolver } from "@hookform/resolvers/zod";
import { format } from "date-fns";
import { Calendar as CalendarIcon, Loader2, AlertCircle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { Calendar } from "@/components/ui/calendar";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { DialogFooter } from "@/components/ui/dialog";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { trpc } from "@/trpc/client";
import { toast } from "sonner";
import { projectSchema, type ProjectInput } from "../../schemas";
import { ACTIVE_STATUS_OPTIONS, PRIORITY_OPTIONS } from "./project.constants";
import { cn } from "@/lib/utils";
import { z } from "zod";
import type { Resolver } from "react-hook-form";

type Client = { id: string; companyName: string | null; email: string };

interface CreateProjectFormProps {
  clients: Client[];
  defaultClientId?: string;
  onSuccess?: () => void;
}

// Form-specific schema that includes the tagsInput helper field
const formSchema = projectSchema.extend({
  tagsInput: z.string().optional(),
});

type FormValues = z.infer<typeof formSchema>;

// Helper to parse tags from comma-separated string
function parseTags(value: string): string[] {
  if (!value || value.trim() === "") return [];
  return value
    .split(",")
    .map((t) => t.trim())
    .filter((t) => t.length > 0);
}

export function CreateProjectForm({
  clients,
  defaultClientId = "",
  onSuccess,
}: CreateProjectFormProps) {
  const utils = trpc.useUtils();
  const formRef = useRef<HTMLFormElement>(null);
  const [isStartDateOpen, setIsStartDateOpen] = useState(false);
  const [isDeadlineOpen, setIsDeadlineOpen] = useState(false);

  // React Hook Form setup with Zod validation
  const {
    register,
    handleSubmit,
    control,
    formState: { errors, isSubmitting },
    setValue,
    reset,
    setError,
    clearErrors,
    setFocus,
  } = useForm<FormValues>({
    resolver: zodResolver(formSchema) as Resolver<FormValues>,
    defaultValues: {
      name: "",
      description: "",
      clientId: defaultClientId,
      status: "not_started",
      priority: "medium",
      startDate: null,
      deadline: undefined as unknown as Date,
      budget: null,
      tags: [],
      tagsInput: "",
    },
    mode: "onBlur", // Validate on blur for better UX
    reValidateMode: "onChange", // Re-validate on change after first blur
  });

  // Watch form values for controlled components
  const clientId = useWatch({ control, name: "clientId" });
  const status = useWatch({ control, name: "status" });
  const priority = useWatch({ control, name: "priority" });
  const startDate = useWatch({ control, name: "startDate" });
  const deadline = useWatch({ control, name: "deadline" });

  // tRPC mutation for creating project
  const createProjectMutation = trpc.project.create.useMutation({
    onSuccess: async () => {
      // Invalidate queries affected by a new project
      await Promise.all([
        utils.project.getAll.invalidate(),
        utils.project.getBootstrap.invalidate(),
        utils.dashboard.getMetrics.invalidate(),
        utils.dashboard.getRecentProjects.invalidate(),
        utils.analytics.getDashboardStats.invalidate(),
        utils.clients.getBootstrap.invalidate(),
      ]);

      // Show success toast
      toast.dismiss();
      toast.success("Project launched successfully!", {
        duration: 4000,
      });

      // Reset form
      reset();

      // Call onSuccess callback (closes dialog)
      onSuccess?.();
    },
    onError: (error) => {
      // Handle different error types
      if (error.message.includes("client does not belong")) {
        setError("clientId", {
          type: "manual",
          message: "Selected client does not belong to your organization",
        });
      } else if (
        error.message.includes("network") ||
        error.message.includes("fetch")
      ) {
        setError("root.serverError", {
          type: "manual",
          message: "Network error. Please check your connection and try again.",
        });
      } else if (error.data?.code === "UNAUTHORIZED") {
        setError("root.serverError", {
          type: "manual",
          message: "You are not authorized to create projects.",
        });
      } else if (error.data?.code === "FORBIDDEN") {
        setError("root.serverError", {
          type: "manual",
          message:
            error.message === "This workspace has reached its project limit."
              ? error.message
              : "You do not have permission to create projects.",
        });
      } else {
        setError("root.serverError", {
          type: "manual",
          message: error.message || "Something went wrong. Please try again.",
        });
      }

      // Show error toast
      toast.error("Failed to create project", {
        duration: 5000,
      });
    },
  });

  // Handle form submission
  const onSubmit = useCallback(
    async (data: ProjectInput & { tagsInput?: string }) => {
      try {
        // Clear any previous errors
        clearErrors("root.serverError");

        // Parse tags from comma-separated string
        const tags = parseTags(data.tagsInput || "");

        // Prepare data for mutation
        const payload: ProjectInput = {
          name: data.name,
          description: data.description,
          clientId: data.clientId,
          status: data.status,
          priority: data.priority,
          startDate: data.startDate,
          deadline: data.deadline,
          budget: data.budget,
          tags,
        };

        // Submit via tRPC mutation
        await createProjectMutation.mutateAsync(payload);
      } catch (error) {
        // Error is handled by mutation's onError callback
        console.error("Form submission error:", error);
      }
    },
    [createProjectMutation, clearErrors],
  );

  // Auto-focus first error field when validation fails
  useEffect(() => {
    if (Object.keys(errors).length > 0 && !isSubmitting) {
      // Get first error field name
      const firstErrorField = Object.keys(errors)[0] as keyof typeof errors;

      // Skip root errors (they don't have fields)
      if (firstErrorField !== "root") {
        // Focus the field
        setFocus(firstErrorField as keyof FormValues);
      }
    }
  }, [errors, isSubmitting, setFocus]);

  // Clear field errors on input change
  const handleFieldChange = useCallback(
    (fieldName: keyof ProjectInput) => {
      if (errors[fieldName]) {
        clearErrors(fieldName);
      }
      // Also clear root errors when user starts fixing issues
      if (errors.root?.serverError) {
        clearErrors("root.serverError");
      }
    },
    [errors, clearErrors],
  );

  // Get selected client display name
  const selectedClient = clients.find((c) => c.id === clientId);
  const selectedStatusLabel = ACTIVE_STATUS_OPTIONS.find(
    (o) => o.value === status,
  )?.label;
  const selectedPriorityLabel = PRIORITY_OPTIONS.find(
    (o) => o.value === priority,
  )?.label;

  return (
    <form
      ref={formRef}
      onSubmit={handleSubmit(onSubmit)}
      className="space-y-6 overflow-auto px-6 py-5"
      noValidate // We handle validation with Zod
    >
      {/* Global error message */}
      {errors.root?.serverError && (
        <Alert variant="error" className="rounded-xl">
          <AlertCircle className="size-4" />
          <AlertDescription className="text-xs font-medium">
            {errors.root.serverError.message}
          </AlertDescription>
        </Alert>
      )}

      <div className="grid gap-5">
        {/* Row 1: Project name */}
        <div className="space-y-2">
          <Label htmlFor="name" className="text-foreground text-xs font-medium">
            Project name *
          </Label>
          <Input
            id="name"
            {...register("name", {
              onChange: () => handleFieldChange("name"),
            })}
            placeholder="E.g., Website redesign"
            className={cn(
              "border-input bg-background focus-visible:ring-ring/70 h-10 rounded-lg px-3.5 text-sm",
              errors.name && "border-danger focus-visible:ring-danger/40",
            )}
            disabled={isSubmitting}
            aria-invalid={!!errors.name}
            aria-describedby={errors.name ? "name-error" : undefined}
          />
          {errors.name && (
            <p
              id="name-error"
              className="text-danger text-xs font-medium"
              role="alert"
            >
              {errors.name.message}
            </p>
          )}
        </div>

        {/* Row 2: Client + Budget */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label
              htmlFor="clientId"
              className="text-foreground text-xs font-medium"
            >
              Client *
            </Label>
            <Select
              value={clientId || ""}
              onValueChange={(value) => {
                // Ensure value is always a string (Select always returns string)
                setValue("clientId", value as string, { shouldValidate: true });
                handleFieldChange("clientId");
              }}
              disabled={isSubmitting}
            >
              <SelectTrigger
                id="clientId"
                className={cn(
                  "border-input bg-background focus:ring-ring/70 transition-control h-10 rounded-lg text-sm",
                  errors.clientId && "border-danger focus:ring-danger/40",
                )}
                aria-invalid={!!errors.clientId}
                aria-describedby={
                  errors.clientId ? "clientId-error" : undefined
                }
              >
                <SelectValue placeholder="Select client">
                  {selectedClient
                    ? selectedClient.companyName || selectedClient.email
                    : undefined}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="border-border bg-popover rounded-xl shadow-(--shadow-popover)">
                {clients.map((c) => (
                  <SelectItem
                    key={c.id}
                    value={c.id}
                    className="rounded-lg py-2 text-sm"
                  >
                    {c.companyName || c.email}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
            {errors.clientId && (
              <p
                id="clientId-error"
                className="text-danger text-xs font-medium"
                role="alert"
              >
                {errors.clientId.message}
              </p>
            )}
          </div>

          <div className="space-y-2">
            <Label
              htmlFor="budget"
              className="text-foreground text-xs font-medium"
            >
              Budget ($)
            </Label>
            <div className="relative">
              <span className="text-muted-foreground pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 text-sm font-medium">
                $
              </span>
              <Input
                id="budget"
                type="number"
                {...register("budget", {
                  onChange: () => handleFieldChange("budget"),
                  setValueAs: (v) => (v === "" ? null : parseFloat(v)),
                })}
                placeholder="0"
                className={cn(
                  "border-input bg-background focus-visible:ring-ring/70 h-10 rounded-lg pl-8 text-sm font-medium tabular-nums",
                  errors.budget && "border-danger focus-visible:ring-danger/40",
                )}
                disabled={isSubmitting}
                aria-invalid={!!errors.budget}
                aria-describedby={errors.budget ? "budget-error" : undefined}
              />
            </div>
            {errors.budget && (
              <p
                id="budget-error"
                className="text-danger text-xs font-medium"
                role="alert"
              >
                {errors.budget.message}
              </p>
            )}
          </div>
        </div>

        {/* Row 3: Status + Priority */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label
              htmlFor="status"
              className="text-foreground text-xs font-medium"
            >
              Status
            </Label>
            <Select
              value={status || "not_started"}
              onValueChange={(value) => {
                setValue("status", value as FormValues["status"], {
                  shouldValidate: true,
                });
                handleFieldChange("status");
              }}
              disabled={isSubmitting}
            >
              <SelectTrigger
                id="status"
                className="border-input bg-background focus:ring-ring/70 transition-control h-10 rounded-lg text-sm"
              >
                <SelectValue placeholder="Status">
                  {selectedStatusLabel}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="border-border bg-popover rounded-xl shadow-(--shadow-popover)">
                {ACTIVE_STATUS_OPTIONS.map(({ value, label }) => (
                  <SelectItem
                    key={value}
                    value={value}
                    className="rounded-lg py-2 text-sm"
                  >
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-2">
            <Label
              htmlFor="priority"
              className="text-foreground text-xs font-medium"
            >
              Priority
            </Label>
            <Select
              value={priority || "medium"}
              onValueChange={(value) => {
                setValue("priority", value as FormValues["priority"], {
                  shouldValidate: true,
                });
                handleFieldChange("priority");
              }}
              disabled={isSubmitting}
            >
              <SelectTrigger
                id="priority"
                className="border-input bg-background focus:ring-ring/70 transition-control h-10 rounded-lg text-sm"
              >
                <SelectValue placeholder="Priority">
                  {selectedPriorityLabel}
                </SelectValue>
              </SelectTrigger>
              <SelectContent className="border-border bg-popover rounded-xl shadow-(--shadow-popover)">
                {PRIORITY_OPTIONS.map(({ value, label }) => (
                  <SelectItem
                    key={value}
                    value={value}
                    className="rounded-lg py-2 text-sm"
                  >
                    {label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        </div>

        {/* Row 4: Dates */}
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
          <div className="space-y-2">
            <Label className="text-foreground text-xs font-medium">
              Start date
            </Label>
            <Popover open={isStartDateOpen} onOpenChange={setIsStartDateOpen}>
              <PopoverTrigger
                className="border-input bg-background hover:bg-muted text-foreground focus-visible:ring-ring/70 focus-visible:ring-offset-background transition-control flex h-10 w-full cursor-pointer items-center justify-start rounded-lg border px-3.5 text-left text-sm font-medium shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50"
                disabled={isSubmitting}
              >
                <CalendarIcon className="text-muted-foreground mr-2 size-4 shrink-0" />
                <span className="tabular-nums">
                  {startDate ? format(startDate, "MMM d, yyyy") : "Select date"}
                </span>
              </PopoverTrigger>
              <PopoverContent
                className="border-border bg-popover w-auto overflow-hidden rounded-xl border p-0 shadow-(--shadow-popover)"
                align="start"
              >
                <Calendar
                  mode="single"
                  selected={startDate ?? undefined}
                  onSelect={(date) => {
                    setValue("startDate", date ?? null, {
                      shouldValidate: true,
                    });
                    handleFieldChange("startDate");
                    setIsStartDateOpen(false);
                  }}
                  disabled={isSubmitting}
                />
              </PopoverContent>
            </Popover>
          </div>

          <div className="flex flex-col space-y-2">
            <Label className="text-foreground text-xs font-medium">
              Deadline *
            </Label>
            <Popover open={isDeadlineOpen} onOpenChange={setIsDeadlineOpen}>
              <PopoverTrigger
                className={cn(
                  "border-input bg-background hover:bg-muted text-foreground focus-visible:ring-ring/70 focus-visible:ring-offset-background transition-control flex h-10 w-full cursor-pointer items-center justify-start rounded-lg border px-3.5 text-left text-sm font-medium shadow-(--shadow-control) focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-50",
                  deadline &&
                    "border-warning/35 bg-warning-soft/60 text-warning",
                  errors.deadline &&
                    "border-danger/50 bg-danger-soft text-danger hover:border-danger",
                )}
                disabled={isSubmitting}
                aria-invalid={!!errors.deadline}
                aria-describedby={
                  errors.deadline ? "deadline-error" : undefined
                }
              >
                <CalendarIcon className="mr-2 size-4 shrink-0" />
                <span className="tabular-nums">
                  {deadline
                    ? format(deadline, "MMM d, yyyy")
                    : "Select deadline"}
                </span>
              </PopoverTrigger>
              <PopoverContent
                className="border-border bg-popover w-auto overflow-hidden rounded-xl border p-0 shadow-(--shadow-popover)"
                align="start"
              >
                <Calendar
                  mode="single"
                  selected={deadline}
                  onSelect={(date) => {
                    setValue("deadline", date!, { shouldValidate: true });
                    handleFieldChange("deadline");
                    setIsDeadlineOpen(false);
                  }}
                  disabled={isSubmitting}
                />
              </PopoverContent>
            </Popover>
            {errors.deadline && (
              <p
                id="deadline-error"
                className="text-danger text-xs font-medium"
                role="alert"
              >
                {errors.deadline.message}
              </p>
            )}
          </div>
        </div>

        {/* Tags */}
        <div className="space-y-2">
          <Label htmlFor="tags" className="text-foreground text-xs font-medium">
            Tags (comma-separated)
          </Label>
          <Input
            id="tags"
            {...register("tagsInput", {
              onChange: () => handleFieldChange("tags"),
            })}
            placeholder="E.g., Design, Frontend, Q4"
            className={cn(
              "border-input bg-background focus-visible:ring-ring/70 h-10 rounded-lg px-3.5 text-sm",
              errors.tags && "border-danger focus-visible:ring-danger/40",
            )}
            disabled={isSubmitting}
            aria-invalid={!!errors.tags}
            aria-describedby={errors.tags ? "tags-error" : undefined}
          />
          {errors.tags && (
            <p
              id="tags-error"
              className="text-danger text-xs font-medium"
              role="alert"
            >
              {errors.tags.message}
            </p>
          )}
        </div>

        {/* Description */}
        <div className="space-y-2">
          <Label
            htmlFor="description"
            className="text-foreground text-xs font-medium"
          >
            Description *
          </Label>
          <Textarea
            id="description"
            {...register("description", {
              onChange: () => handleFieldChange("description"),
            })}
            placeholder="Project goals, deliverables, and key notes…"
            rows={3}
            className={cn(
              "border-input bg-background focus-visible:ring-ring/70 transition-control h-24 resize-none rounded-lg p-3.5 text-sm leading-relaxed",
              errors.description &&
                "border-danger focus-visible:ring-danger/40",
            )}
            disabled={isSubmitting}
            aria-invalid={!!errors.description}
            aria-describedby={
              errors.description ? "description-error" : undefined
            }
          />
          {errors.description && (
            <p
              id="description-error"
              className="text-danger text-xs font-medium"
              role="alert"
            >
              {errors.description.message}
            </p>
          )}
        </div>
      </div>

      <DialogFooter className="border-border bg-muted/30 -mx-6 -mb-5 border-t px-6 py-4">
        <Button
          type="submit"
          disabled={isSubmitting}
          className="h-10 w-full rounded-lg px-5 text-sm font-medium sm:w-auto"
        >
          {isSubmitting ? (
            <>
              <Loader2 className="mr-2 size-4 animate-spin" />
              Creating…
            </>
          ) : (
            "Create project"
          )}
        </Button>
      </DialogFooter>
    </form>
  );
}
