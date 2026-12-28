"use client";

// src/app/(public)/sign/[token]/_components/SigningPageClient.tsx
// Client-facing contract signing UI.
//
// Features:
//   - Scrollable contract body (pre-sanitized by server)
//   - IntersectionObserver sentinel at contract bottom → unlocks signing
//   - Two-tab signature capture: Type (cursive CSS font) / Draw (canvas)
//   - Canvas: mouse + PointerEvents for touch, prevents page scroll while drawing
//   - "I agree to sign electronically" checkbox
//   - Submit disabled until: scrolled + name + email valid + checkbox checked

import { useCallback, useEffect, useRef, useState } from "react";
import { signContractAction } from "./signContract";
import { cn } from "@/lib/utils";
import { CheckCircle2, Loader2, Eraser, Pencil, Type } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

// ─── Types ───────────────────────────────────────────────────────────────────

interface SigningPageClientProps {
  contractId: string;
  token: string;
  title: string;
  sanitizedHtml: string;
  signerEmail: string;
  emailSuffix: string;
  org: { name: string; logoUrl: string | null };
}

type TabMode = "type" | "draw";

// ─── Component ────────────────────────────────────────────────────────────────

export function SigningPageClient({
  contractId,
  token,
  title,
  sanitizedHtml,
  signerEmail: initialEmail,
  emailSuffix,
  org,
}: SigningPageClientProps) {
  const [hasScrolled, setHasScrolled] = useState(false);
  const [tab, setTab] = useState<TabMode>("type");
  const [signerName, setSignerName] = useState("");
  const [signerEmail, setSignerEmail] = useState(initialEmail);
  const [agreed, setAgreed] = useState(false);
  const [isPending, setIsPending] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [emailConfirmed, setEmailConfirmed] = useState(false);
  const [emailConfirmValue, setEmailConfirmValue] = useState("");
  const emailConfirmError =
    emailConfirmValue.length > 0 && emailConfirmValue !== emailSuffix
      ? "Email suffix does not match."
      : null;

  // Canvas refs
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [hasDrawn, setHasDrawn] = useState(false);
  const isDrawingRef = useRef(false);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);

  // Scroll sentinel ref
  const sentinelRef = useRef<HTMLDivElement>(null);

  // ── Scroll sentinel ────────────────────────────────────────────────────────
  useEffect(() => {
    const sentinel = sentinelRef.current;
    if (!sentinel) return;

    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry!.isIntersecting) setHasScrolled(true);
      },
      { threshold: 0.9 },
    );
    observer.observe(sentinel);
    return () => observer.disconnect();
  }, []);

  // ── Canvas drawing ─────────────────────────────────────────────────────────
  function getPoint(e: PointerEvent | MouseEvent, canvas: HTMLCanvasElement) {
    const rect = canvas.getBoundingClientRect();
    const clientX = "clientX" in e ? e.clientX : 0;
    const clientY = "clientY" in e ? e.clientY : 0;
    return {
      x: (clientX - rect.left) * (canvas.width / rect.width),
      y: (clientY - rect.top) * (canvas.height / rect.height),
    };
  }

  const onPointerDown = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      canvas.setPointerCapture(e.pointerId);
      isDrawingRef.current = true;
      lastPointRef.current = getPoint(e.nativeEvent, canvas);
      // Prevent page scroll while drawing
      e.preventDefault();
    },
    [],
  );

  const onPointerMove = useCallback(
    (e: React.PointerEvent<HTMLCanvasElement>) => {
      if (!isDrawingRef.current) return;
      const canvas = canvasRef.current;
      const ctx = canvas?.getContext("2d");
      if (!canvas || !ctx || !lastPointRef.current) return;

      const current = getPoint(e.nativeEvent, canvas);
      ctx.beginPath();
      ctx.moveTo(lastPointRef.current.x, lastPointRef.current.y);
      ctx.lineTo(current.x, current.y);
      // The same ink must read on the signing surface and in the exported PDF.
      ctx.strokeStyle = getComputedStyle(canvas)
        .getPropertyValue("--primary")
        .trim();
      ctx.lineWidth = 2.5;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      ctx.stroke();

      lastPointRef.current = current;
      setHasDrawn(true);
      e.preventDefault();
    },
    [],
  );

  const onPointerUp = useCallback(() => {
    isDrawingRef.current = false;
    lastPointRef.current = null;
  }, []);

  function clearCanvas() {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext("2d");
    if (!canvas || !ctx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    setHasDrawn(false);
  }

  // ── Validation ─────────────────────────────────────────────────────────────
  const emailValid = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(signerEmail);
  const nameValid = signerName.trim().length >= 2;
  const signatureReady = tab === "type" ? nameValid : hasDrawn;
  const canSubmit =
    hasScrolled && nameValid && emailValid && agreed && signatureReady;

  // ── Submit ─────────────────────────────────────────────────────────────────
  async function handleSign() {
    if (!canSubmit) return;
    setIsPending(true);
    setError(null);

    try {
      let signatureDataUrl: string | undefined;

      if (tab === "draw") {
        const canvas = canvasRef.current;
        const ctx = canvas?.getContext("2d");
        const pixels =
          canvas && ctx
            ? ctx.getImageData(0, 0, canvas.width, canvas.height).data
            : null;
        const visibleInk = pixels?.some(
          (alpha, index) =>
            index % 4 === 3 &&
            alpha *
              (255 -
                Math.min(
                  pixels[index - 3]!,
                  pixels[index - 2]!,
                  pixels[index - 1]!,
                )) >=
              16 * 255,
        );
        if (!visibleInk || !canvas) {
          setHasDrawn(false);
          setIsPending(false);
          setError("Draw a visible signature before signing.");
          return;
        }
        signatureDataUrl = canvas.toDataURL("image/png");
      }

      await signContractAction({
        token,
        contractId,
        signerName: signerName.trim(),
        signerEmail: signerEmail.trim(),
        signatureDataUrl,
        tabMode: tab,
      });
    } catch {
      setError("Signing failed. Please try again or contact the sender.");
      setIsPending(false);
    }
  }

  return (
    <div className="bg-background min-h-svh">
      {/* Agency header */}
      <header className="bg-card border-border sticky top-0 z-10 flex flex-wrap items-center gap-x-3 gap-y-1 border-b px-4 py-3 sm:px-6">
        {org.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={org.logoUrl}
            alt={org.name}
            className="h-8 max-w-36 object-contain"
          />
        ) : (
          <span className="text-foreground text-sm font-semibold wrap-anywhere">
            {org.name}
          </span>
        )}
        <span aria-hidden className="text-muted-foreground">
          ·
        </span>
        <span className="text-muted-foreground text-sm leading-relaxed">
          Contract for your signature
        </span>
      </header>

      <main className="mx-auto max-w-3xl space-y-5 px-4 py-6 sm:space-y-6 sm:px-6 sm:py-10">
        {/* Contract title */}
        <h1 className="text-foreground text-2xl font-semibold tracking-tight wrap-anywhere">
          {title}
        </h1>

        {/* Scroll-to-unlock notice */}
        {!hasScrolled && (
          <div className="bg-warning-soft text-warning border-warning/25 flex items-start gap-2 rounded-md border px-3 py-2.5 text-sm">
            <span aria-hidden>↓</span>
            Please scroll through the entire contract before signing.
          </div>
        )}

        {/* Contract body */}
        <div
          className="prose prose-neutral dark:prose-invert bg-card prose-a:text-link max-w-none overflow-x-auto rounded-xl border p-5 wrap-anywhere shadow-(--shadow-panel) sm:p-8"
          dangerouslySetInnerHTML={{ __html: sanitizedHtml }}
        />

        {/* Scroll sentinel — signing unlocks when this is visible */}
        <div ref={sentinelRef} className="h-1" aria-hidden="true" />

        {/* Signature capture section */}
        <div
          className={cn(
            "bg-card rounded-xl border shadow-(--shadow-panel) transition-[opacity,border-color] duration-(--duration-base) ease-(--ease-out-quart) motion-reduce:transition-none",
            hasScrolled
              ? "border-border"
              : "border-border-strong pointer-events-none",
          )}
          id="signature-section"
          inert={!hasScrolled}
        >
          {/* Email verification */}
          {!emailConfirmed && (
            <div className="space-y-4 p-5 sm:p-6">
              <h2 className="text-foreground text-base font-semibold tracking-tight">
                Verify your email
              </h2>
              <p className="text-muted-foreground text-sm leading-relaxed">
                Please type the last 4 characters of the email address that
                received this signing link.
              </p>
              <Label htmlFor="email-ending" className="text-xs font-medium">
                Email ending
              </Label>
              <Input
                id="email-ending"
                className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full"
                placeholder="e.g. .com"
                value={emailConfirmValue}
                onChange={(e) => setEmailConfirmValue(e.target.value)}
              />
              {emailConfirmError && (
                <p role="alert" className="text-destructive text-sm">
                  {emailConfirmError}
                </p>
              )}
              <Button
                onClick={() => {
                  if (emailConfirmValue === emailSuffix)
                    setEmailConfirmed(true);
                }}
                disabled={emailConfirmValue !== emailSuffix}
                className="h-11 w-full"
              >
                Confirm email
              </Button>
            </div>
          )}

          {emailConfirmed && (
            <>
              <div className="space-y-4 border-b p-5 sm:p-6">
                <h2 className="text-foreground text-base font-semibold tracking-tight">
                  Your details
                </h2>
                <div className="grid gap-4 sm:grid-cols-2">
                  <div className="space-y-1.5">
                    <Label htmlFor="signer-name">Full name</Label>
                    <Input
                      id="signer-name"
                      className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full"
                      placeholder="Jane Smith"
                      value={signerName}
                      onChange={(e) => setSignerName(e.target.value)}
                      autoComplete="name"
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="signer-email">Email address</Label>
                    <Input
                      id="signer-email"
                      className="has-focus-visible:outline-ring h-11 has-focus-visible:ring-0 has-focus-visible:outline-2 has-focus-visible:outline-offset-2 [&>input]:h-full"
                      type="email"
                      placeholder="jane@company.com"
                      value={signerEmail}
                      onChange={(e) => setSignerEmail(e.target.value)}
                      autoComplete="email"
                    />
                  </div>
                </div>
              </div>

              {/* Signature tabs */}
              <div className="space-y-4 p-5 sm:p-6">
                <div className="flex items-center gap-2">
                  <h2 className="text-foreground text-base font-semibold tracking-tight">
                    Your signature
                  </h2>
                </div>

                {/* Tab switcher */}
                <div className="bg-muted flex w-fit gap-1 rounded-md border p-1">
                  {(["type", "draw"] as TabMode[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      id={`signature-tab-${t}`}
                      aria-pressed={tab === t}
                      onClick={() => {
                        onPointerUp();
                        setTab(t);
                      }}
                      className={cn(
                        "transition-control focus-visible:ring-ring/70 focus-visible:ring-offset-background flex min-h-11 cursor-pointer items-center gap-1.5 rounded-md border border-transparent px-3 text-sm focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none disabled:pointer-events-none disabled:opacity-50 motion-safe:active:scale-[0.985]",
                        tab === t
                          ? "bg-card text-accent-blue border-accent-blue font-medium shadow-(--shadow-control)"
                          : "text-muted-foreground hover:bg-background hover:text-foreground",
                      )}
                    >
                      {t === "type" ? <Type size={13} /> : <Pencil size={13} />}
                      {t === "type" ? "Type" : "Draw"}
                    </button>
                  ))}
                </div>

                {/* Type mode */}
                {tab === "type" && (
                  <div className="space-y-2">
                    <div className="bg-muted flex min-h-24 items-center justify-center rounded-md border px-3 py-2 text-center wrap-anywhere">
                      {signerName ? (
                        <span className="text-foreground font-serif text-3xl italic">
                          {signerName}
                        </span>
                      ) : (
                        <span className="text-muted-foreground text-sm">
                          Your name will appear here
                        </span>
                      )}
                    </div>
                    <p className="text-muted-foreground text-xs">
                      Typed signatures are rendered as your legal signature.
                    </p>
                  </div>
                )}

                {/* Draw mode */}
                <div hidden={tab !== "draw"} className="space-y-2">
                  <div className="relative">
                    <canvas
                      ref={canvasRef}
                      id="signature-canvas"
                      width={600}
                      height={150}
                      className="bg-background border-control min-h-24 w-full cursor-crosshair touch-none rounded-md border"
                      onPointerDown={onPointerDown}
                      onPointerMove={onPointerMove}
                      onPointerUp={onPointerUp}
                      onPointerCancel={onPointerUp}
                      onPointerLeave={onPointerUp}
                      style={{ touchAction: "none" }}
                    />
                    {!hasDrawn && (
                      <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
                        <span className="text-muted-foreground text-sm">
                          Draw your signature here
                        </span>
                      </div>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={clearCanvas}
                    className="text-link transition-control hover:bg-accent-blue-soft focus-visible:ring-ring/70 focus-visible:ring-offset-background inline-flex min-h-11 cursor-pointer items-center gap-2 rounded-md px-2.5 text-sm underline-offset-4 hover:underline focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none active:opacity-80 disabled:pointer-events-none disabled:opacity-50"
                  >
                    <Eraser size={12} />
                    Clear
                  </button>
                </div>
              </div>

              {/* Agreement + submit */}
              <div className="space-y-4 border-t p-5 sm:p-6">
                <label
                  className="flex min-h-11 cursor-pointer items-start gap-3"
                  id="agree-label"
                >
                  <input
                    type="checkbox"
                    id="agree-checkbox"
                    checked={agreed}
                    onChange={(e) => setAgreed(e.target.checked)}
                    className="accent-primary focus-visible:ring-ring/70 focus-visible:ring-offset-background mt-0.5 size-4 shrink-0 cursor-pointer rounded focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
                  />
                  <span className="text-muted-foreground text-sm leading-relaxed">
                    I agree to use electronic signatures for this document and
                    understand that my electronic signature is as legally
                    binding as a handwritten signature.
                  </span>
                </label>

                {error && (
                  <p role="alert" className="text-destructive text-sm">
                    {error}
                  </p>
                )}

                <Button
                  id="sign-document-btn"
                  className="h-11 w-full gap-2"
                  disabled={!canSubmit || isPending}
                  onClick={handleSign}
                >
                  {isPending ? (
                    <Loader2 size={15} className="motion-safe:animate-spin" />
                  ) : (
                    <CheckCircle2 size={15} />
                  )}
                  {isPending ? "Signing…" : "Sign document"}
                </Button>

                {!hasScrolled && (
                  <p className="text-muted-foreground text-center text-xs">
                    Scroll through the contract to enable signing.
                  </p>
                )}
              </div>
            </>
          )}

          {!emailConfirmed && (
            <p className="text-muted-foreground px-5 pb-5 text-sm sm:px-6 sm:pb-6">
              Verify your email above to access the signing form.
            </p>
          )}
        </div>
      </main>
    </div>
  );
}
