import { Button } from "@/components/ui/button";
import { ArrowRight, Loader2 } from "lucide-react";
import { useFormStatus } from "react-dom";

export default function SubmitButton({ disabled }: { disabled: boolean }) {
  const { pending } = useFormStatus();
  return (
    <Button
      type="submit"
      className="group h-11 w-full"
      disabled={pending || disabled}
    >
      {pending && (
        <Loader2 aria-hidden className="size-4 motion-safe:animate-spin" />
      )}
      {pending ? "Creating workspace…" : "Launch workspace"}
      {!pending && (
        <ArrowRight
          aria-hidden
          className="transition-control size-4 motion-safe:group-hover:translate-x-0.5"
        />
      )}
    </Button>
  );
}
