"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createTRPCContext } from "@/lib/trpc/init";
import { setActiveOrg, clearActiveOrg } from "@/lib/auth/orgSwitcher";
import { getClientIp } from "@/lib/auth/client-ip";
import { readAccessTokenClaims } from "@/lib/auth/getCachedUser";
import { invalidateUserCache } from "@/lib/auth/invalidateUserCache";
import {
  loginSchema,
  signupSchema,
  resetPasswordSchema,
  updatePasswordSchema,
  verifyOtpSchema,
  resendOtpSchema,
  type LoginFormType,
  type SignupInput,
  type ResetPasswordInput,
  type UpdatePasswordInput,
  type VerifyOtpInput,
  type ResendOtpInput,
} from "../schemas";
import {
  authRateLimit,
  signupRateLimit,
  passwordResetRateLimit,
  passwordResetEmailRateLimit,
  checkAccountLockout,
  recordFailedLogin,
  clearAccountLockout,
  RATE_LIMIT_ERROR,
  ACCOUNT_LOCKED_ERROR,
} from "@/lib/rateLimit";
import {
  checkSharedRateLimit,
  RATE_LIMIT_UNAVAILABLE,
} from "@/lib/rate-limit-availability";
import { blockToken, getMutationRateLimiter } from "@/lib/redis";
import { portalLoginDestination } from "@/lib/auth/portal-destination";
import { logAuthEvent } from "@/lib/authAudit";
import { getLoginReturnPath, serializeReturnPath } from "../return-path";

const passwordResetError =
  "Could not request a password reset. Please try again.";

function logProviderError(
  operation: string,
  error: { code?: string; status?: number },
) {
  console.error(`[auth] ${operation} failed:`, {
    code: error.code,
    status: error.status,
  });
}

async function allowPasswordReset(email: string, ip: string): Promise<boolean> {
  const normalized = email.toLowerCase();
  return (
    (await checkSharedRateLimit(
      passwordResetRateLimit,
      `${normalized}:${ip}`,
    )) && (await checkSharedRateLimit(passwordResetEmailRateLimit, normalized))
  );
}

export type AuthState<T> = {
  error?: string;
  fieldErrors?: Partial<Record<keyof T, string[]>>;
  success?: boolean;
};

/** Sign in with the existing account controls and resolve the local destination. */
export async function loginAction(
  _prevState: AuthState<LoginFormType>,
  formData: FormData,
): Promise<AuthState<LoginFormType>> {
  const parsed = loginSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten()
        .fieldErrors as AuthState<LoginFormType>["fieldErrors"],
    };
  }

  const ip = getClientIp(await headers()) ?? "unknown";
  const email = parsed.data.email;

  try {
    if (await checkAccountLockout(email, ip))
      return { error: ACCOUNT_LOCKED_ERROR };
    if (
      !(await checkSharedRateLimit(
        authRateLimit,
        `${email.toLowerCase()}:${ip}`,
      ))
    ) {
      return { error: RATE_LIMIT_ERROR };
    }
  } catch {
    return { error: RATE_LIMIT_UNAVAILABLE };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signInWithPassword({
    email,
    password: parsed.data.password,
  });

  if (error) {
    let justLocked: boolean;
    try {
      justLocked = await recordFailedLogin(email, ip);
    } catch {
      return { error: RATE_LIMIT_UNAVAILABLE };
    }
    await logAuthEvent({
      event: "login_failure",
      ip,
      metadata: { emailPrefix: email.slice(0, 3) + "***" },
    });
    return {
      error: justLocked
        ? ACCOUNT_LOCKED_ERROR
        : "Invalid email or password. Please try again.",
    };
  }

  await clearAccountLockout(email, ip);
  await logAuthEvent({
    event: "login_success",
    ip,
  });

  // Get user's org context
  const ctx = await createTRPCContext();

  const customHost = (await headers()).has("x-custom-domain");
  const value = formData.get("next");
  const destination = portalLoginDestination(
    typeof value === "string" ? value : null,
    customHost,
  );

  if (customHost) {
    if (!ctx) {
      await supabase.auth.signOut({ scope: "local" });
      return {
        error: "This account does not have access to this client portal.",
      };
    }
    await setActiveOrg(ctx.orgId);
    return redirect(serializeReturnPath(destination ?? "/portal"));
  }

  // If user has org membership, set active org cookie and route
  if (ctx) {
    await setActiveOrg(ctx.orgId);
    return redirect(
      destination
        ? serializeReturnPath(destination)
        : getLoginReturnPath(value),
    );
  }

  // No org membership - redirect to onboarding
  return redirect("/onboarding");
}

/** Create an account and send a verification code. */
export async function signupAction(
  _prevState: AuthState<SignupInput>,
  formData: FormData,
): Promise<AuthState<SignupInput>> {
  const parsed = signupSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten()
        .fieldErrors as AuthState<SignupInput>["fieldErrors"],
    };
  }

  const ip = getClientIp(await headers()) ?? "unknown";
  try {
    if (!(await checkSharedRateLimit(signupRateLimit, ip)))
      return { error: RATE_LIMIT_ERROR };
  } catch {
    return { error: RATE_LIMIT_UNAVAILABLE };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.signUp({
    email: parsed.data.email,
    password: parsed.data.password,
    options: {
      data: {
        name: parsed.data.name,
      },
    },
  });

  if (error) {
    logProviderError("Sign up", error);
    return { error: "Could not create your account. Please try again." };
  }

  // ponytail: audit log for signup
  await logAuthEvent({
    event: "signup",
    ip,
    metadata: { email: parsed.data.email },
  });

  return redirect(
    "/verify?type=signup&email=" + encodeURIComponent(parsed.data.email),
  );
}

/** Request a recovery code subject to the IP and email quotas. */
export async function resetPasswordAction(
  _prevState: AuthState<ResetPasswordInput>,
  formData: FormData,
): Promise<AuthState<ResetPasswordInput>> {
  const parsed = resetPasswordSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten()
        .fieldErrors as AuthState<ResetPasswordInput>["fieldErrors"],
    };
  }

  const ip = getClientIp(await headers()) ?? "unknown";
  try {
    if (!(await allowPasswordReset(parsed.data.email, ip)))
      return { error: RATE_LIMIT_ERROR };
  } catch {
    return { error: RATE_LIMIT_UNAVAILABLE };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
  );

  if (error) {
    logProviderError("Password reset request", error);
    return { error: passwordResetError };
  }

  // ponytail: audit log for password reset request
  await logAuthEvent({
    event: "password_reset_request",
    ip,
    metadata: { email: parsed.data.email },
  });

  return redirect(
    "/verify?type=recovery&email=" + encodeURIComponent(parsed.data.email),
  );
}

/** Save a new password for the recovery session and confirm it to the form. */
export async function updatePasswordAction(
  _prevState: AuthState<UpdatePasswordInput>,
  formData: FormData,
): Promise<AuthState<UpdatePasswordInput>> {
  const parsed = updatePasswordSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten()
        .fieldErrors as AuthState<UpdatePasswordInput>["fieldErrors"],
    };
  }

  const ip = getClientIp(await headers()) ?? "unknown";
  const supabase = await createClient();
  const {
    data: { user },
    error: userError,
  } = await supabase.auth.getUser();
  if (userError || !user)
    return { error: "Sign in again to change your password." };

  try {
    if (!(await checkSharedRateLimit(getMutationRateLimiter, user.id))) {
      return { error: RATE_LIMIT_ERROR };
    }
  } catch {
    return { error: RATE_LIMIT_UNAVAILABLE };
  }

  const {
    data: { session },
  } = await supabase.auth.getSession();
  const jwt = session?.access_token;
  const previous = jwt && readAccessTokenClaims(jwt);
  if (!jwt || !previous)
    return { error: "Sign in again to change your password." };

  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });
  if (error) {
    logProviderError("Password change", error);
    await logAuthEvent({
      event: "password_change",
      ip,
      metadata: { success: false },
    });
    return { error: "Could not change your password. Please try again." };
  }

  let refreshed = false;
  try {
    const { error: revokeError } = await supabase.auth.signOut({
      scope: "others",
    });
    if (revokeError) throw revokeError;
    // updateUser preserves the current JWT, so rotate it before blocking it.
    const { data, error: refreshError } = await supabase.auth.refreshSession();
    if (refreshError) throw refreshError;
    const nextToken = data.session?.access_token;
    const nextClaims = nextToken && readAccessTokenClaims(nextToken);
    refreshed = Boolean(nextClaims && nextClaims.blockId !== previous.blockId);
  } catch (error) {
    console.error("[updatePasswordAction] Session rotation failed:", error);
  }

  const blocked = await blockToken(previous.blockId, previous.expiresAt);
  await invalidateUserCache(jwt);
  await logAuthEvent({
    event: "password_change",
    ip,
    metadata: { success: true },
  });

  if (!blocked || !refreshed) {
    return { error: "Password changed. Sign in again to continue." };
  }
  return { success: true };
}

/** Verify the supplied code for account creation or password recovery. */
export async function verifyOtpAction(
  _prevState: AuthState<VerifyOtpInput>,
  formData: FormData,
): Promise<AuthState<VerifyOtpInput>> {
  const parsed = verifyOtpSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten()
        .fieldErrors as AuthState<VerifyOtpInput>["fieldErrors"],
    };
  }

  const ip = getClientIp(await headers()) ?? "unknown";
  try {
    if (
      !(await checkSharedRateLimit(
        authRateLimit,
        `${parsed.data.email.toLowerCase()}:${ip}`,
      ))
    )
      return { error: RATE_LIMIT_ERROR };
  } catch {
    return { error: RATE_LIMIT_UNAVAILABLE };
  }

  const supabase = await createClient();
  const { error } = await supabase.auth.verifyOtp({
    email: parsed.data.email,
    token: parsed.data.token,
    type: parsed.data.type,
  });

  if (error) {
    logProviderError("OTP verification", error);
    return {
      error: "Could not verify the code. Check it or request a new one.",
    };
  }

  if (parsed.data.type === "recovery") {
    return redirect("/update-password");
  } else {
    return redirect("/dashboard");
  }
}

/** Request another code for the current verification flow. */
export async function resendOtpAction(
  _prevState: AuthState<ResendOtpInput>,
  formData: FormData,
): Promise<AuthState<ResendOtpInput>> {
  const parsed = resendOtpSchema.safeParse(Object.fromEntries(formData));

  if (!parsed.success) {
    return {
      fieldErrors: parsed.error.flatten()
        .fieldErrors as AuthState<ResendOtpInput>["fieldErrors"],
    };
  }

  const ip = getClientIp(await headers()) ?? "unknown";
  try {
    const allowed =
      parsed.data.type === "recovery"
        ? await allowPasswordReset(parsed.data.email, ip)
        : await checkSharedRateLimit(
            authRateLimit,
            `${parsed.data.email.toLowerCase()}:${ip}`,
          );
    if (!allowed) return { error: RATE_LIMIT_ERROR };
  } catch {
    return { error: RATE_LIMIT_UNAVAILABLE };
  }

  const supabase = await createClient();

  if (parsed.data.type === "recovery") {
    const { error } = await supabase.auth.resetPasswordForEmail(
      parsed.data.email,
    );
    if (error) {
      logProviderError("Password reset resend", error);
      return { error: passwordResetError };
    }
  } else {
    const { error } = await supabase.auth.resend({
      email: parsed.data.email,
      type: "signup",
    });
    if (error) {
      logProviderError("OTP resend", error);
      return {
        error: "Could not resend the verification code. Please try again.",
      };
    }
  }

  return { success: true };
}

/** Sign out and clear the active workspace after Supabase confirms logout. */
export async function logoutAction(): Promise<{ error: string }> {
  const supabase = await createClient();
  let jwt: string | undefined;
  let userId: string | undefined;

  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    jwt = session?.access_token;
    const {
      data: { user },
    } = await supabase.auth.getUser();
    userId = user?.id;
  } catch (error) {
    console.error("[logoutAction] Failed to read session for logout:", error);
  }

  const { error } = await supabase.auth.signOut();
  if (error) {
    return { error: "Could not sign out. Please try again." };
  }

  try {
    if (jwt) {
      const previous = readAccessTokenClaims(jwt);
      if (previous) await blockToken(previous.blockId, previous.expiresAt);
      await invalidateUserCache(jwt);
    }

    await logAuthEvent({ event: "logout", userId });
  } catch (e) {
    console.error(
      "[logoutAction] Failed to invalidate the session or log logout:",
      e,
    );
  }

  await clearActiveOrg();
  (await cookies()).delete("has_org");

  return redirect("/login");
}
