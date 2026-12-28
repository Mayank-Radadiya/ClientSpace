import { Link2Off } from "lucide-react";
import type { Metadata } from "next";
import Link from "next/link";
import { verificationParamsSchema } from "@/features/auth/schemas";
import VerifyOtpForm from "@/features/auth/components/verify/VerifyOtpForm";

export const metadata: Metadata = {
  title: "Verify your email",
  description: "Check your email for the verification link",
};

interface VerifyPageProps {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default async function VerifyPage({ searchParams }: VerifyPageProps) {
  const params = verificationParamsSchema.safeParse(await searchParams);

  if (!params.success) {
    return (
      <main className="bg-card w-full space-y-3 rounded-xl border p-5 text-center shadow-(--shadow-panel) sm:p-8">
        <span className="bg-muted text-muted-foreground mx-auto grid size-11 place-items-center rounded-lg">
          <Link2Off aria-hidden className="size-5" />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">
          Invalid verification request
        </h1>
        <p className="text-muted-foreground text-sm leading-relaxed">
          Restart account creation or password recovery to request a new code.
        </p>
        <div className="text-link flex flex-wrap justify-center gap-x-4 gap-y-2 text-sm underline underline-offset-4">
          <Link href="/sign-up">Restart sign-up</Link>
          <Link href="/forgot-password">Restart password recovery</Link>
          <Link href="/login">Sign in</Link>
        </div>
      </main>
    );
  }

  const { email, type } = params.data;

  return (
    <main className="w-full">
      <VerifyOtpForm email={email} type={type} />
    </main>
  );
}
