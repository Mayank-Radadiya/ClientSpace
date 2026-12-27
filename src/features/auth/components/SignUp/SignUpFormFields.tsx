import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import useSignUpForm from "./useSignUpForm";
import { Loader, User, Mail, Lock, AlertCircle } from "lucide-react";
import { PasswordField } from "../PasswordField";
import { useEffect } from "react";
import { Label } from "@/components/ui/label";
import { Alert } from "@/components/ui/alert";
import { toast } from "sonner";

function SignUpFormFields() {
  const {
    register,
    handleSubmit,
    handleSignUp,
    state,
    isSubmitting,
    formState,
  } = useSignUpForm();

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
        onSubmit={handleSubmit(handleSignUp)}
      >
        {/* Full Name */}
        <div className="space-y-1.5">
          <Label htmlFor="name" className="text-foreground text-xs font-medium">
            Full Name
          </Label>
          <div className="relative flex items-center justify-between">
            <div className="text-muted-foreground pointer-events-none absolute inset-y-0 left-0 z-10 flex items-center pl-3">
              <User className="h-4 w-4" />
            </div>
            <Input
              id="name"
              {...register("name")}
              type="text"
              placeholder="John Doe"
              required
              className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full [&>input]:pl-10"
              aria-invalid={!!formState.errors.name}
              aria-describedby={
                formState.errors.name ? "name-error" : undefined
              }
            />
          </div>
          {formState.errors.name && (
            <p
              id="name-error"
              role="alert"
              className="text-destructive mt-1.5 flex items-center gap-1.5 text-xs font-medium"
            >
              <AlertCircle className="h-3.5 w-3.5" />
              {formState.errors.name.message}
            </p>
          )}
        </div>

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
              placeholder="m@example.com"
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

        {/* Confirm Password */}
        <div className="space-y-1.5">
          <div className="flex items-center justify-between">
            <Label
              htmlFor="confirmPassword"
              className="text-foreground text-xs font-medium"
            >
              Confirm Password
            </Label>
          </div>
          <PasswordField
            id="confirmPassword"
            aria-invalid={!!formState.errors.confirmPassword}
            aria-describedby={
              formState.errors.confirmPassword
                ? "confirm-password-error"
                : undefined
            }
            {...register("confirmPassword")}
            leftIcon={<Lock className="h-4 w-4" />}
          />
          {formState.errors.confirmPassword && (
            <p
              id="confirm-password-error"
              role="alert"
              className="text-destructive mt-1.5 flex items-center gap-1.5 text-xs font-medium"
            >
              <AlertCircle className="h-3.5 w-3.5" />
              {formState.errors.confirmPassword.message}
            </p>
          )}
        </div>

        {/* Submit */}
        <Button type="submit" disabled={isSubmitting} className="h-11 w-full">
          {isSubmitting ? (
            <>
              <Loader className="mr-2 size-4 motion-safe:animate-spin" />
              Creating account...
            </>
          ) : (
            "Sign up"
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

export default SignUpFormFields;
