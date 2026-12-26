import { LoginForm } from "@/features/auth/components/Login/LoginForm";
import { getLoginReturnPath } from "@/features/auth/return-path";
import { Metadata } from "next";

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
  return <LoginForm returnPath={getLoginReturnPath(next)} />;
}
