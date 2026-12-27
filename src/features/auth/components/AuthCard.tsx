"use client";

import Link from "next/link";
import Image from "next/image";

interface AuthCardProps {
  children: React.ReactNode;
  formType: "login" | "sign-up";
  footerUrl?: string;
}

const config = {
  login: {
    heading: "Welcome back",
    description: "Sign in to your ClientSpace account.",
    footerText: "Don't have an account?",
    footerLinkText: "Sign up",
    footerHref: "/sign-up",
  },
  "sign-up": {
    heading: "Create an account",
    description: "Create your ClientSpace account to set up a workspace.",
    footerText: "Already have an account?",
    footerLinkText: "Sign in",
    footerHref: "/login",
  },
};

const AuthCard = ({ children, formType, footerUrl }: AuthCardProps) => {
  const { heading, description, footerText, footerLinkText, footerHref } =
    config[formType];

  return (
    <main className="bg-card text-card-foreground w-full rounded-xl border p-5 shadow-(--shadow-panel) sm:p-8">
      <div className="flex flex-col">
        {/* Header section */}
        <div className="mb-6 flex flex-col items-center text-center">
          <div className="bg-accent-blue-soft mb-4 grid size-11 place-items-center rounded-lg">
            <Image src="/logo.svg" alt="" width={24} height={24} />
          </div>
          <h1 className="text-foreground text-2xl font-semibold tracking-tight">
            {heading}
          </h1>
          <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
            {description}
          </p>
        </div>

        {/* Form content injected from parent */}
        <div className="mb-5 w-full">{children}</div>

        {/* Footer */}
        <div className="text-muted-foreground border-t pt-3 text-center text-sm">
          {footerText}{" "}
          <Link
            href={footerUrl ?? footerHref}
            prefetch={footerUrl ? false : undefined}
            className="text-link inline-flex min-h-8 items-center justify-center rounded-md font-medium underline-offset-4 hover:underline pointer-coarse:min-h-11 pointer-coarse:min-w-11"
          >
            {footerLinkText}
          </Link>
        </div>
      </div>
    </main>
  );
};

export default AuthCard;
