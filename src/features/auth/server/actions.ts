"use server";

import { redirect } from "next/navigation";
import { cookies, headers } from "next/headers";
import { createClient } from "@/lib/supabase/server";
import { createTRPCContext } from "@/lib/trpc/init";
import { setActiveOrg, clearActiveOrg } from "@/lib/auth/orgSwitcher";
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
import { blockToken } from "@/lib/redis";
import { portalLoginDestination } from "@/lib/auth/portal-destination";
import { logAuthEvent } from "@/lib/authAudit";
import { getLoginReturnPath, serializeReturnPath } from "../return-path";

async function getClientIp(): Promise<string> {
  const headersList = await headers();
  return (
    headersList.get("x-forwarded-for")?.split(",")[0]?.trim() ??
    headersList.get("x-real-ip") ??
    "unknown"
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

  const ip = await getClientIp();
  const email = parsed.data.email;

  try {
    if (await checkAccountLockout(email))
      return { error: ACCOUNT_LOCKED_ERROR };
    if (!(await checkSharedRateLimit(authRateLimit, `${email}:${ip}`))) {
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
      justLocked = await recordFailedLogin(email);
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

  await clearAccountLockout(email);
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

  const ip = await getClientIp();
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
    return { error: error.message };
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

  try {
    if (
      !(await checkSharedRateLimit(passwordResetRateLimit, parsed.data.email))
    )
      return { error: RATE_LIMIT_ERROR };
  } catch {
    return { error: RATE_LIMIT_UNAVAILABLE };
  }

  const ip = await getClientIp();
  const supabase = await createClient();
  const { error } = await supabase.auth.resetPasswordForEmail(
    parsed.data.email,
  );

  if (error) {
    return { error: error.message };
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

  const ip = await getClientIp();
  const supabase = await createClient();
  const { error } = await supabase.auth.updateUser({
    password: parsed.data.password,
  });

  if (error) {
    await logAuthEvent({
      event: "password_change",
      ip,
      metadata: { success: false },
    });
    return { error: error.message };
  }

  // ponytail: invalidate the cached session so old tokens can't ride the 55s TTL
  try {
    const {
      data: { session },
    } = await supabase.auth.getSession();
    if (session?.access_token) {
      await invalidateUserCache(session.access_token);
    }
  } catch (e) {
    console.error("[updatePasswordAction] Cache invalidation failed:", e);
  }

  await logAuthEvent({
    event: "password_change",
    ip,
    metadata: { success: true },
  });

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

  const ip = await getClientIp();
  try {
    if (
      !(await checkSharedRateLimit(authRateLimit, `${parsed.data.email}:${ip}`))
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
    return { error: error.message };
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

  const ip = await getClientIp();
  try {
    if (
      !(await checkSharedRateLimit(authRateLimit, `${parsed.data.email}:${ip}`))
    )
      return { error: RATE_LIMIT_ERROR };
  } catch {
    return { error: RATE_LIMIT_UNAVAILABLE };
  }

  const supabase = await createClient();

  if (parsed.data.type === "recovery") {
    const { error } = await supabase.auth.resetPasswordForEmail(
      parsed.data.email,
    );
    if (error) {
      return { error: error.message };
    }
  } else {
    const { error } = await supabase.auth.resend({
      email: parsed.data.email,
      type: "signup",
    });
    if (error) {
      return { error: error.message };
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
      const parts = jwt.split(".");
      if (parts.length === 3) {
        try {
          const payload = JSON.parse(
            Buffer.from(parts[1]!, "base64url").toString("utf-8"),
          ) as { jti?: string; exp?: number };
          if (payload.jti && payload.exp) {
            await blockToken(payload.jti, payload.exp * 1000);
          }
        } catch {
          /* ignore parse errors */
        }
      }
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
