"use client";

import { useActionState } from "react";
import { LogOut } from "lucide-react";
import { Button } from "@/components/ui/button";
import { logoutAction } from "@/features/auth/server/actions";

export function PortalLogoutForm() {
  const [state, action, pending] = useActionState<{ error: string } | null>(
    logoutAction,
    null,
  );

  return (
    <form action={action} aria-busy={pending} className="text-right">
      <Button
        variant="ghost"
        size="sm"
        type="submit"
        disabled={pending}
        className="portal-accent-ring text-muted-foreground hover:text-foreground pointer-coarse:min-h-11"
      >
        <LogOut aria-hidden="true" className="size-4" />
        {pending ? "Signing out…" : "Sign out"}
      </Button>
      {state?.error && (
        <p className="text-destructive mt-1 text-xs" role="alert">
          {state.error}
        </p>
      )}
    </form>
  );
}
