import { Badge } from "@/components/ui/badge";

export function DigestStatus({ status }: { status: "draft" | "sent" }) {
  return (
    <Badge dot variant={status === "draft" ? "default" : "warning"}>
      {status === "draft" ? "Draft" : "Sent"}
    </Badge>
  );
}
