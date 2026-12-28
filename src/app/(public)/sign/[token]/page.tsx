import { getClientIp } from "@/lib/auth/client-ip";
import { LockKeyhole } from "lucide-react";
import {
  checkSharedRateLimit,
  RATE_LIMIT_UNAVAILABLE,
} from "@/lib/rate-limit-availability";
// src/app/(public)/sign/[token]/page.tsx
// Public contract signing page — no authentication required.
//
import type { Metadata } from "next";
import { headers } from "next/headers";
import { notFound } from "next/navigation";
import {
  canonicalSigningSnapshot,
  signingDocumentRelations,
} from "@/lib/contracts/contract-document";
import { withSystemRLS } from "@/db/createDrizzleClient";
import { contracts } from "@/db/schema";
import { and, eq, gt, isNull, sql } from "drizzle-orm";
import { readDocumentSnapshot } from "@/lib/contracts/signing-hash";
import {
  hashSigningToken,
  signingTokenSchema,
} from "@/lib/contracts/signing-token";
import { contractSignRateLimit } from "@/lib/rateLimit";
import { SigningPageClient } from "./_components/SigningPageClient";

export const dynamic = "force-dynamic";

interface PageProps {
  params: Promise<{ token: string }>;
}

export function generateMetadata(): Metadata {
  return {
    title: "Review & Sign Contract | ClientSpace",
    description: "Review and electronically sign this contract.",
    referrer: "no-referrer",
    robots: { index: false, follow: false }, // Never index signing URLs
  };
}

// ─── Error states ─────────────────────────────────────────────────────────────

function SigningError({ title, message }: { title: string; message: string }) {
  return (
    <main className="bg-background grid min-h-svh place-items-center px-4 py-6">
      <section className="bg-card w-full max-w-md space-y-3 rounded-xl border p-5 text-center shadow-(--shadow-panel) sm:p-8">
        <span className="bg-muted text-muted-foreground mx-auto grid size-11 place-items-center rounded-lg">
          <LockKeyhole aria-hidden className="size-5" />
        </span>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        <p className="text-muted-foreground text-sm leading-relaxed">
          {message}
        </p>
      </section>
    </main>
  );
}

// ─── Page ─────────────────────────────────────────────────────────────────────

export default async function SignContractPage({ params }: PageProps) {
  const { token } = await params;

  if (!signingTokenSchema.safeParse(token).success) return notFound();

  const ip = getClientIp(await headers()) ?? "unknown";
  let success: boolean;
  try {
    success = await checkSharedRateLimit(contractSignRateLimit, `view:${ip}`);
  } catch {
    return (
      <SigningError
        title="Signing temporarily unavailable"
        message={RATE_LIMIT_UNAVAILABLE}
      />
    );
  }
  if (!success) {
    return (
      <SigningError
        title="Too many attempts"
        message="Wait a few minutes, then try again."
      />
    );
  }

  const tokenHash = hashSigningToken(token);
  const contract = await withSystemRLS((tx) =>
    tx.query.contracts.findFirst({
      where: eq(contracts.signingToken, tokenHash),
      columns: {
        id: true,
        title: true,
        status: true,
        bodyHtml: true,
        documentSnapshot: true,
        signingTokenExpiresAt: true,
        signedAt: true,
      },
      with: signingDocumentRelations,
    }),
  );

  // Token not found
  if (!contract) {
    return (
      <SigningError
        title="Link not found"
        message="This signing link doesn't exist or has already been used. Please contact the sender for a new link."
      />
    );
  }

  // Already signed
  if (contract.status === "signed") {
    return (
      <SigningError
        title="Already signed"
        message={`This contract was signed on ${new Date(contract.signedAt!).toLocaleDateString("en-US", { dateStyle: "long" })}. Check your email for your copy.`}
      />
    );
  }

  // Declined
  if (contract.status === "declined") {
    return (
      <SigningError
        title="Contract declined"
        message="This contract was declined. Please contact the sender if you'd like to reconsider."
      />
    );
  }

  // Expired or voided
  if (contract.status === "expired" || contract.status === "draft") {
    return (
      <SigningError
        title="Link expired"
        message="This signing link is no longer active. Please contact the sender to receive a new one."
      />
    );
  }

  if (
    !contract.signingTokenExpiresAt ||
    contract.signingTokenExpiresAt <= new Date()
  ) {
    return (
      <SigningError
        title="Link expired"
        message="This signing link expired. Please contact the sender to receive a fresh link."
      />
    );
  }

  const documentSnapshot = canonicalSigningSnapshot(contract);
  const firstView = contract.status === "sent";
  if (firstView || documentSnapshot !== contract.documentSnapshot) {
    const viewedAt = new Date();
    const [viewed] = await withSystemRLS((tx) =>
      tx
        .update(contracts)
        .set({
          ...(firstView ? { status: "viewed" as const, viewedAt } : {}),
          documentSnapshot,
          updatedAt: viewedAt,
        })
        .where(
          and(
            eq(contracts.id, contract.id),
            eq(contracts.signingToken, tokenHash),
            eq(contracts.status, contract.status),
            gt(contracts.signingTokenExpiresAt, sql`clock_timestamp()`),
            contract.documentSnapshot === null
              ? isNull(contracts.documentSnapshot)
              : eq(contracts.documentSnapshot, contract.documentSnapshot),
          ),
        )
        .returning({ id: contracts.id }),
    );
    if (!viewed) {
      return (
        <SigningError
          title="Link changed"
          message="Reload the signing link to check if it is still active."
        />
      );
    }
  }

  const document = readDocumentSnapshot(documentSnapshot);
  const signerEmail = contract.client?.email ?? "";
  const emailSuffix =
    signerEmail.length >= 4 ? signerEmail.slice(-4) : signerEmail;

  return (
    <SigningPageClient
      contractId={contract.id}
      token={token}
      title={document.title}
      sanitizedHtml={document.bodyHtml}
      signerEmail={signerEmail}
      emailSuffix={emailSuffix}
      org={{
        name: contract.organization?.name ?? "Agency",
        logoUrl: contract.organization?.logoUrl ?? null,
      }}
    />
  );
}
