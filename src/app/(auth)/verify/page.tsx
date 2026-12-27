import { Link2Off } from "lucide-react";
import { Metadata } from "next";
import VerifyOtpForm from "@/features/auth/components/verify/VerifyOtpForm";

export const metadata: Metadata = {
  title: "Verify your email",
  description: "Check your email for the verification link",
};

interface VerifyPageProps {
  searchParams: {
    type?: string;
    email?: string;
  };
}

export default async function VerifyPage({ searchParams }: VerifyPageProps) {
  const params = await searchParams;
  const type = params?.type;
  const email = params?.email;

  if (!email || !type) {
    return (
      <main className="bg-card w-full space-y-3 rounded-xl border p-5 text-center shadow-(--shadow-panel) sm:p-8">
        <span className="bg-muted text-muted-foreground mx-auto grid size-11 place-items-center rounded-lg">
          <Link2Off aria-hidden className="size-5" />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">
          Invalid verification request
        </h1>
        <p className="text-muted-foreground text-sm leading-relaxed">
          Open the verification link from your email to continue.
        </p>
      </main>
    );
  }

  // Ensure type is strongly typed to the expected literal union
  const actionType = type === "recovery" ? "recovery" : "signup";

  return (
    <main className="w-full">
      <VerifyOtpForm email={email} type={actionType} />
    </main>
  );
}
