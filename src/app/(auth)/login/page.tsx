import { LoginForm } from "@/features/auth/components/Login/LoginForm";
import { getLoginReturnPath } from "@/features/auth/return-path";
import { Metadata } from "next";
import { headers } from "next/headers";
import { portalLoginDestination } from "@/lib/auth/portal-destination";
import { getAppUrl } from "@/lib/app-url";

export const metadata: Metadata = {
  title: "Login",
  description: "Sign in to your account",
};

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string | string[] }>;
}) {
  const { next } = await searchParams;
  const customHost = (await headers()).has("x-custom-domain");
  return (
    <LoginForm
      returnPath={
        portalLoginDestination(
          typeof next === "string" ? next : null,
          customHost,
        ) ?? (customHost ? "/portal" : getLoginReturnPath(next))
      }
      signupUrl={customHost ? getAppUrl("/sign-up") : undefined}
      recoveryUrl={
        customHost ? getAppUrl("/forgot-password") : "/forgot-password"
      }
    />
  );
}
