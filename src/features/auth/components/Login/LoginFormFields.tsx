import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import useLoginForm from "./useLoginForm";
import { Loader, Lock, Mail, AlertCircle } from "lucide-react";
import { PasswordField } from "../PasswordField";
import { useEffect } from "react";
import Link from "next/link";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { toast } from "sonner";

function LoginFormFields({
  returnPath,
  recoveryUrl,
}: {
  returnPath: string;
  recoveryUrl: string;
}) {
  const {
    register,
    handleSubmit,
    handleLogin,
    state,
    isSubmitting,
    formState,
  } = useLoginForm(returnPath);

  useEffect(() => {
    if (state?.error) {
      toast.error(state.error);
    }
  }, [state?.error]);

  return (
    <>
      <form
        className="space-y-5"
        aria-busy={isSubmitting}
        onSubmit={handleSubmit(handleLogin)}
      >
        {/* Email */}
        <div className="space-y-1.5">
          <Label
            htmlFor="email"
            className="text-foreground text-xs font-medium"
          >
            Email address
          </Label>
          <div className="relative flex items-center justify-between">
            <div className="text-muted-foreground pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center pl-3">
              <Mail className="h-4 w-4" />
            </div>
            <Input
              id="email"
              {...register("email")}
              type="email"
              placeholder="name@company.com"
              required
              className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full [&>input]:pl-10"
              aria-invalid={!!formState.errors.email}
              aria-describedby={
                formState.errors.email ? "email-error" : undefined
              }
            />
          </div>
          {formState.errors.email && (
            <p
              id="email-error"
              role="alert"
              className="text-destructive mt-1.5 flex items-center gap-1.5 text-xs font-medium"
            >
              <AlertCircle className="h-3.5 w-3.5" />
              {formState.errors.email.message}
            </p>
          )}
        </div>

        {/* Password */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label
              htmlFor="password"
              className="text-foreground text-xs font-medium"
            >
              Password
            </Label>
            <Link
              href={recoveryUrl}
              className="text-link inline-flex min-h-8 items-center rounded-md text-xs font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11"
            >
              Forgot password?
            </Link>
          </div>
          <PasswordField
            id="password"
            aria-invalid={!!formState.errors.password}
            aria-describedby={
              formState.errors.password ? "password-error" : undefined
            }
            {...register("password")}
            leftIcon={<Lock className="h-4 w-4" />}
          />
          {formState.errors.password && (
            <p
              id="password-error"
              role="alert"
              className="text-destructive mt-1.5 flex items-center gap-1.5 text-xs font-medium"
            >
              <AlertCircle className="h-3.5 w-3.5" />
              {formState.errors.password.message}
            </p>
          )}
        </div>

        {/* Submit */}
        <Button type="submit" disabled={isSubmitting} className="h-11 w-full">
          {isSubmitting ? (
            <>
              <Loader className="mr-2 size-4 motion-safe:animate-spin" />
              Signing in...
            </>
          ) : (
            "Sign in"
          )}
        </Button>

        {state?.error && (
          <div>
            <Alert
              variant="error"
              className="border-destructive/25 bg-danger-soft text-destructive flex items-center gap-2 rounded-md"
            >
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span>{state.error}</span>
            </Alert>
          </div>
        )}
      </form>
    </>
  );
}

export default LoginFormFields;
