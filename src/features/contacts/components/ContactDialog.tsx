import { Controller, type UseFormReturn } from "react-hook-form";
import { z } from "zod";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogTitle } from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
} from "@/components/ui/select";

export const contactFormSchema = z.object({
  name: z.string().min(1, "Name is required").max(100, "Name is too long"),
  email: z.string().email("Invalid email address").max(150),
  phone: z.string().max(30).optional().or(z.literal("")),
  company: z.string().max(100).optional().or(z.literal("")),
  category: z.enum(["lead", "vendor", "partner", "other"]),
  clientId: z.string().optional().or(z.literal("")),
});

export type ContactFormValues = z.infer<typeof contactFormSchema>;

export interface LinkedClient {
  id: string;
  companyName: string | null;
  contactName: string | null;
  email: string;
}

const textFields = [
  { name: "name", label: "Name *", placeholder: "Sarah Jenkins", type: "text" },
  {
    name: "email",
    label: "Email address *",
    placeholder: "sarah@example.com",
    type: "email",
  },
  {
    name: "phone",
    label: "Phone number",
    placeholder: "+1 (555) 019-2834",
    type: "tel",
  },
  { name: "company", label: "Company", placeholder: "Acme Corp", type: "text" },
] as const;

export function ContactDialog({
  open,
  onOpenChange,
  editing,
  clients,
  form,
  onSubmit,
  saving,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  editing: boolean;
  clients: LinkedClient[];
  form: UseFormReturn<ContactFormValues>;
  onSubmit: (values: ContactFormValues) => void;
  saving: boolean;
}) {
  const {
    handleSubmit,
    register,
    control,
    formState: { errors },
  } = form;
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md overflow-y-auto p-5 sm:p-6">
        <DialogTitle className="mb-4">
          {editing ? "Edit contact" : "Add contact"}
        </DialogTitle>
        <form onSubmit={handleSubmit(onSubmit)} className="space-y-4">
          <div className="grid gap-3 min-[400px]:grid-cols-2">
            {textFields.map(({ name, label, placeholder, type }) => (
              <div
                key={name}
                className={
                  name === "name" || name === "email"
                    ? "col-span-full min-w-0 space-y-1.5"
                    : "min-w-0 space-y-1.5"
                }
              >
                <Label
                  htmlFor={`contact-${name}`}
                  className="text-xs font-medium"
                >
                  {label}
                </Label>
                <Input
                  id={`contact-${name}`}
                  aria-invalid={Boolean(errors[name])}
                  aria-describedby={
                    errors[name] ? `contact-${name}-error` : undefined
                  }
                  placeholder={placeholder}
                  type={type}
                  className="border-control bg-background h-11 min-w-0 text-sm"
                  {...register(name)}
                />
                {errors[name] && (
                  <p
                    id={`contact-${name}-error`}
                    className="text-xs font-medium text-(--danger)"
                  >
                    {errors[name]?.message}
                  </p>
                )}
              </div>
            ))}
          </div>
          <div className="grid gap-3 min-[400px]:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="category" className="text-xs font-medium">
                Category *
              </Label>
              <Controller
                control={control}
                name="category"
                render={({ field }) => (
                  <Select onValueChange={field.onChange} value={field.value}>
                    <SelectTrigger
                      id="category"
                      className="border-control bg-background h-11 min-w-0 text-sm"
                    >
                      <span className="capitalize">{field.value}</span>
                    </SelectTrigger>
                    <SelectContent className="text-sm">
                      <SelectItem value="lead">Lead</SelectItem>
                      <SelectItem value="vendor">Vendor</SelectItem>
                      <SelectItem value="partner">Partner</SelectItem>
                      <SelectItem value="other">Other</SelectItem>
                    </SelectContent>
                  </Select>
                )}
              />
            </div>

            <div className="space-y-1.5">
              <Label htmlFor="clientId" className="text-xs font-medium">
                Linked client
              </Label>
              <Controller
                control={control}
                name="clientId"
                render={({ field }) => {
                  const linked = clients.find(
                    (client) => client.id === field.value,
                  );
                  return (
                    <Select
                      onValueChange={field.onChange}
                      value={field.value || "_none"}
                    >
                      <SelectTrigger
                        id="clientId"
                        className="border-control bg-background h-11 min-w-0 text-sm"
                      >
                        <span className="truncate">
                          {linked?.companyName ||
                            linked?.contactName ||
                            linked?.email ||
                            "None"}
                        </span>
                      </SelectTrigger>
                      <SelectContent className="max-h-[200px] overflow-y-auto text-sm">
                        <SelectItem value="_none">None</SelectItem>
                        {clients.map((client) => (
                          <SelectItem key={client.id} value={client.id}>
                            {client.companyName ||
                              client.contactName ||
                              client.email}
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  );
                }}
              />
            </div>
          </div>

          <div className="border-border flex flex-wrap justify-end gap-2 border-t pt-4">
            <Button
              type="button"
              variant="outline"
              className="border-control pointer-coarse:min-h-11"
              onClick={() => onOpenChange(false)}
            >
              Cancel
            </Button>
            <Button
              type="submit"
              disabled={saving}
              className="pointer-coarse:min-h-11"
            >
              {saving ? "Saving…" : "Save contact"}
            </Button>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
