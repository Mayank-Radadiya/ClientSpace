import { LoginForm } from "@/features/auth/components/Login/LoginForm";
import { Metadata } from "next";
import { headers } from "next/headers";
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
      next={typeof next === "string" ? next : undefined}
      recoveryUrl={
        customHost ? getAppUrl("/forgot-password") : "/forgot-password"
      }
    />
  );
}
