import type { ReactNode } from "react";
import { Link2Off } from "lucide-react";
import styles from "./invitation.module.css";

export function InvitationPageFrame({ children }: { children: ReactNode }) {
  return (
    <main className="bg-background grid min-h-svh place-items-center px-4 py-6 sm:py-10">
      <div className={styles.invitation}>{children}</div>
    </main>
  );
}

export function InvitationUnavailable({
  missingToken,
}: {
  missingToken?: boolean;
}) {
  return (
    <main className="bg-background grid min-h-svh place-items-center px-4 py-6">
      <section className="bg-card w-full max-w-md space-y-3 rounded-xl border p-5 text-center shadow-(--shadow-panel) sm:p-8">
        <span className="bg-muted text-muted-foreground mx-auto grid size-11 place-items-center rounded-lg">
          <Link2Off aria-hidden className="size-5" />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">
          {missingToken ? "Invalid invitation link" : "Invitation not found"}
        </h1>
        <p className="text-muted-foreground text-sm leading-relaxed">
          {missingToken
            ? "The invitation link appears to be invalid or incomplete."
            : "This invitation may have expired, been revoked, or already been accepted."}
        </p>
        <p className="text-muted-foreground text-sm leading-relaxed">
          Ask the organization that invited you for a new link.
        </p>
      </section>
    </main>
  );
}
