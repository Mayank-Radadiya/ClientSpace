"use client";

import { useId, useState, type FormEvent } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function SharePasswordForm({ token }: { token: string }) {
  const id = useId();
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const password = new FormData(event.currentTarget).get("password");
    setPending(true);
    setError("");

    try {
      const response = await fetch(`/api/share/${token}/password`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
      });

      if (response.ok) {
        window.location.reload();
        return;
      }

      setError(
        response.status === 429
          ? "Too many attempts. Wait a few minutes and try again."
          : response.status === 401
            ? "We couldn’t unlock the link. Check the password or ask for a new link."
            : "The password couldn’t be verified. Try again.",
      );
    } catch {
      setError("The password couldn’t be verified. Try again.");
    }
    setPending(false);
  }

  return (
    <form
      method="post"
      className="space-y-3"
      onSubmit={submit}
      aria-busy={pending}
    >
      <Label htmlFor={id} className="text-xs font-medium">
        Share password
      </Label>
      <Input
        id={id}
        name="password"
        type="password"
        autoComplete="off"
        required
        minLength={8}
        maxLength={128}
        aria-invalid={!!error}
        className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full"
        aria-describedby={error ? `${id}-error` : undefined}
      />
      {error && (
        <p id={`${id}-error`} role="alert" className="text-destructive text-sm">
          {error}
        </p>
      )}
      <Button
        type="submit"
        disabled={pending}
        className="h-11 w-full sm:w-auto"
      >
        {pending ? "Unlocking…" : "Unlock share"}
      </Button>
    </form>
  );
}
