import { Badge } from "@/components/ui/badge";
import type { ContractStatus } from "../schemas";

export const contractStatuses = {
  draft: { label: "Draft", variant: "secondary" },
  sent: { label: "Sent", variant: "warning" },
  viewed: { label: "Viewed", variant: "info" },
  signed: { label: "Signed", variant: "success" },
  declined: { label: "Declined", variant: "error" },
  expired: { label: "Expired", variant: "secondary" },
} satisfies Record<
  ContractStatus,
  {
    label: string;
    variant: "secondary" | "warning" | "info" | "success" | "error";
  }
>;

export function ContractStatusBadge({ status }: { status: ContractStatus }) {
  const { label, variant } = contractStatuses[status] ?? contractStatuses.draft;
  return (
    <Badge variant={variant} dot className="whitespace-nowrap">
      {label}
    </Badge>
  );
}
