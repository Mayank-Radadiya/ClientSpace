"use client";

/**
 * SlideToApprove — production-quality tactile approval gesture
 *
 * Features:
 *   - Framer Motion drag (pointer-event-based; works on iOS/Android touch)
 *   - canvas-confetti burst on confirmed server success
 *   - Keyboard fallback: hold Enter/Space 500 ms to confirm (progress ring shown)
 *   - a tap or click opens a confirmation dialog in all motion modes
 *   - No double-submission: disabled once onApproved() is in flight
 *   - Error path: thumb snaps back, toast shown
 *   - Self-contained — no external CSS file
 */

import { useCallback, useEffect, useRef, useState } from "react";
import { motion, useMotionValue, useTransform, animate } from "motion/react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogPopup,
  DialogTitle,
  DialogTrigger,
} from "@/components/ui/dialog";
import { toast } from "sonner";

// ─── Confetti ─────────────────────────────────────────────────────────────────
type ConfettiFn = (opts: {
  particleCount: number;
  spread: number;
  origin: { x: number; y: number };
  colors?: string[];
  gravity: number;
  scalar: number;
}) => void;

const CONFETTI_COLOR_TOKENS = [
  "--success",
  "--portal-accent",
  "--accent-blue",
  "--warning",
] as const;

let confettiFn: ConfettiFn | null = null;

async function loadConfetti(): Promise<ConfettiFn> {
  if (confettiFn) return confettiFn;
  const mod = await import("canvas-confetti");
  confettiFn = mod.default as unknown as ConfettiFn;
  return confettiFn;
}

/**
 * Resolve semantic CSS custom properties (including oklch / brand tokens) into
 * 6-digit hex strings required by canvas-confetti without hardcoding hex values.
 */
function resolveConfettiColors(sourceEl: HTMLElement | null): string[] {
  if (typeof window === "undefined" || typeof document === "undefined") {
    return [];
  }
  const target = sourceEl ?? document.documentElement;
  const styles = window.getComputedStyle(target);
  const rootStyles = window.getComputedStyle(document.documentElement);
  const canvas = document.createElement("canvas");
  canvas.width = 1;
  canvas.height = 1;
  const ctx = canvas.getContext("2d", { willReadFrequently: true });
  const resolved: string[] = [];

  for (const token of CONFETTI_COLOR_TOKENS) {
    const raw = (
      styles.getPropertyValue(token) || rootStyles.getPropertyValue(token)
    ).trim();
    if (!raw) continue;
    if (/^#[0-9a-f]{6}$/i.test(raw)) {
      resolved.push(raw);
      continue;
    }
    if (!ctx) continue;
    ctx.clearRect(0, 0, 1, 1);
    ctx.fillStyle = raw;
    ctx.fillRect(0, 0, 1, 1);
    const [r = 0, g = 0, b = 0, a = 0] = ctx.getImageData(0, 0, 1, 1).data;
    if (a > 0) {
      resolved.push(
        "#" + [r, g, b].map((c) => c.toString(16).padStart(2, "0")).join(""),
      );
    }
  }

  return Array.from(new Set(resolved));
}

function fireConfetti(sourceEl: HTMLElement | null) {
  const colors = resolveConfettiColors(sourceEl);
  loadConfetti()
    .then((fire) => {
      const opts = {
        particleCount: 80,
        spread: 60,
        origin: { x: 0.5, y: 0.8 },
        ...(colors.length > 0 ? { colors } : {}),
        gravity: 1.2,
        scalar: 0.9,
      };
      fire(opts);
      // Staggered second burst for celebration feel
      setTimeout(() => {
        fire({ ...opts, particleCount: 40, spread: 40 });
      }, 800);
    })
    .catch(() => {
      // Confetti is optional; ignore load errors
    });
}

// ─── Constants ────────────────────────────────────────────────────────────────
const THUMB_SIZE = 48; // px — diameter of the draggable handle
const TRACK_PADDING = 4; // px — gap between thumb edge and track edge
const KEYBOARD_HOLD_MS = 500; // ms to hold Enter/Space before confirming

// ─── Keyboard progress ring ───────────────────────────────────────────────────
function KeyboardProgressRing({ progress }: { progress: number }) {
  const r = 10;
  const circumference = 2 * Math.PI * r;
  const offset = circumference * (1 - progress);
  return (
    <svg
      width="24"
      height="24"
      viewBox="0 0 24 24"
      className="absolute inset-0 m-auto"
    >
      <circle
        cx="12"
        cy="12"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeOpacity="0.25"
      />
      <circle
        cx="12"
        cy="12"
        r={r}
        fill="none"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeDasharray={circumference}
        strokeDashoffset={offset}
        strokeLinecap="round"
        style={{ transition: "stroke-dashoffset 50ms linear" }}
        transform="rotate(-90 12 12)"
      />
    </svg>
  );
}

// ─── Spinner ──────────────────────────────────────────────────────────────────
function Spinner() {
  return (
    <svg
      className="animate-spin"
      width="20"
      height="20"
      viewBox="0 0 20 20"
      fill="none"
      aria-hidden
    >
      <circle
        cx="10"
        cy="10"
        r="8"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeOpacity="0.25"
      />
      <path
        d="M10 2a8 8 0 0 1 8 8"
        stroke="currentColor"
        strokeWidth="2.5"
        strokeLinecap="round"
      />
    </svg>
  );
}

// ─── Icons (inline SVGs — Tabler-style chevrons-right & check) ───────────────
function ChevronRightDouble() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M6 6l6 6-6 6" />
      <path d="M12 6l6 6-6 6" />
    </svg>
  );
}

function CheckIcon() {
  return (
    <svg
      width="20"
      height="20"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="2.5"
      strokeLinecap="round"
      strokeLinejoin="round"
      aria-hidden
    >
      <path d="M5 12l5 5L20 7" />
    </svg>
  );
}

// ─── Props ────────────────────────────────────────────────────────────────────
export interface SlideToApproveProps {
  label?: string;
  sublabel?: string;
  onApproved: () => Promise<void>;
  disabled?: boolean;
  variant?: "default" | "destructive";
}

// ─── Component ────────────────────────────────────────────────────────────────
export function SlideToApprove({
  label = "Slide to approve",
  sublabel,
  onApproved,
  disabled = false,
  variant = "default",
}: SlideToApproveProps) {
  // ── Reduced-motion gate ──────────────────────────────────────────────────
  const reducedMotion = useReducedMotion();

  // ── Refs ─────────────────────────────────────────────────────────────────
  const trackRef = useRef<HTMLDivElement>(null);
  const confettiFiredRef = useRef(false);
  const submitting = useRef(false);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // ── State ─────────────────────────────────────────────────────────────────
  const [phase, setPhase] = useState<"idle" | "loading" | "success" | "error">(
    "idle",
  );

  // Keyboard hold state
  const [keyProgress, setKeyProgress] = useState(0);
  const keyTimerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const keyStartRef = useRef<number | null>(null);

  // ── Motion values ─────────────────────────────────────────────────────────
  const x = useMotionValue(0);

  // Derive label opacity from thumb position (fades out as thumb slides right)
  const labelOpacity = useTransform(x, () => {
    const track = trackRef.current;
    if (!track) return 1;
    const maxX = track.clientWidth - THUMB_SIZE - TRACK_PADDING * 2;
    return Math.max(0, 1 - (x.get() / maxX) * 1.4);
  });

  // ── Helpers ───────────────────────────────────────────────────────────────
  const isEffectivelyDisabled =
    disabled || phase === "loading" || phase === "success";

  const getMaxX = useCallback(() => {
    const track = trackRef.current;
    if (!track) return 0;
    return track.clientWidth - THUMB_SIZE - TRACK_PADDING * 2;
  }, []);

  const snapBack = useCallback(() => {
    void animate(x, 0, { type: "spring", stiffness: 400, damping: 30 });
  }, [x]);

  const snapForward = useCallback(() => {
    void animate(x, getMaxX(), { type: "spring", stiffness: 200, damping: 25 });
  }, [x, getMaxX]);

  // ── Approval execution ────────────────────────────────────────────────────
  const executeApproval = useCallback(async () => {
    if (isEffectivelyDisabled || submitting.current) return;
    submitting.current = true;
    setPhase("loading");
    snapForward();

    // Haptic feedback (mobile)
    try {
      if (typeof navigator !== "undefined" && "vibrate" in navigator) {
        navigator.vibrate(50);
      }
    } catch {
      // Not supported — ignore
    }

    try {
      await onApproved();

      // Confetti only fires on confirmed server success, once per session
      if (!reducedMotion && !confettiFiredRef.current) {
        confettiFiredRef.current = true;
        fireConfetti(trackRef.current);
      }

      setPhase("success");
    } catch (err) {
      setPhase("error");
      snapBack();

      const message =
        err instanceof Error
          ? err.message
          : "Approval failed. Please try again.";
      toast.error(message);
    } finally {
      submitting.current = false;
    }
  }, [isEffectivelyDisabled, onApproved, reducedMotion, snapForward, snapBack]);

  // ── Drag completion check ─────────────────────────────────────────────────
  const onDragEnd = useCallback(() => {
    const maxX = getMaxX();
    // Success threshold: within 8px of right edge
    if (x.get() >= maxX - 8) {
      void executeApproval();
    } else {
      snapBack();
    }
  }, [x, getMaxX, executeApproval, snapBack]);

  // ── Keyboard interaction ──────────────────────────────────────────────────
  const startKeyHold = useCallback(() => {
    if (isEffectivelyDisabled || keyTimerRef.current) return;
    keyStartRef.current = Date.now();
    keyTimerRef.current = setInterval(() => {
      const elapsed = Date.now() - (keyStartRef.current ?? Date.now());
      const progress = Math.min(elapsed / KEYBOARD_HOLD_MS, 1);
      setKeyProgress(progress);
      if (progress >= 1) {
        clearInterval(keyTimerRef.current!);
        keyTimerRef.current = null;
        setKeyProgress(0);
        void executeApproval();
      }
    }, 16);
  }, [isEffectivelyDisabled, executeApproval]);

  const cancelKeyHold = useCallback(() => {
    if (keyTimerRef.current) {
      clearInterval(keyTimerRef.current);
      keyTimerRef.current = null;
    }
    setKeyProgress(0);
    keyStartRef.current = null;
  }, []);

  useEffect(() => {
    return () => {
      if (keyTimerRef.current) clearInterval(keyTimerRef.current);
    };
  }, []);

  // ── Track colours by state ────────────────────────────────────────────────
  const trackStyle: React.CSSProperties =
    phase === "success"
      ? {
          background: "var(--success-soft)",
          borderColor: "var(--success)",
        }
      : phase === "error"
        ? {
            background: "var(--danger-soft)",
            borderColor: "var(--danger)",
          }
        : variant === "destructive"
          ? {
              background: "var(--muted)",
              borderColor: "var(--destructive)",
            }
          : {
              background: "var(--muted)",
              borderColor: "var(--border)",
            };

  const thumbStyle: React.CSSProperties =
    phase === "success"
      ? {
          background: "var(--success)",
          color: "var(--success-foreground)",
          borderColor: "var(--success)",
        }
      : phase === "error"
        ? {
            background: "var(--danger)",
            color: "var(--destructive-foreground)",
            borderColor: "var(--danger)",
          }
        : variant === "destructive"
          ? {
              background: "var(--destructive)",
              color: "var(--destructive-foreground)",
              borderColor: "var(--destructive)",
            }
          : {
              background: "var(--portal-accent-action, var(--primary))",
              color: "var(--portal-accent-text, var(--primary-foreground))",
              borderColor: "transparent",
            };

  return (
    <div className="space-y-2">
      {sublabel && <p className="text-muted-foreground text-xs">{sublabel}</p>}
      {!reducedMotion && (
        <div
          ref={trackRef}
          role="button"
          tabIndex={isEffectivelyDisabled ? -1 : 0}
          aria-label="Slide to approve asset delivery"
          aria-disabled={isEffectivelyDisabled}
          onKeyDown={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              e.preventDefault();
              startKeyHold();
            }
          }}
          onKeyUp={(e) => {
            if (e.key === "Enter" || e.key === " ") {
              cancelKeyHold();
            }
          }}
          onBlur={cancelKeyHold}
          style={{
            position: "relative",
            height: 56,
            borderRadius: 28,
            border: "1px solid",
            overflow: "hidden",
            userSelect: "none",
            WebkitUserSelect: "none",
            transition:
              "background-color var(--duration-base) var(--ease-out-quart), border-color var(--duration-base) var(--ease-out-quart)",
            cursor: isEffectivelyDisabled ? "not-allowed" : "default",
            opacity: disabled ? 0.55 : 1,
            ...trackStyle,
          }}
          className="focus-visible:ring-ring/70 focus-visible:ring-offset-background focus-visible:ring-2 focus-visible:ring-offset-2 focus-visible:outline-none"
        >
          {/* Label */}
          <motion.span
            style={{ opacity: phase === "success" ? 1 : labelOpacity }}
            className="pointer-events-none absolute inset-0 flex items-center justify-center text-sm font-medium"
            aria-hidden
            transition={{ duration: 0.2 }}
          >
            <span
              style={{
                color:
                  phase === "success"
                    ? "var(--success)"
                    : "var(--muted-foreground)",
                transition: "color var(--duration-fast) var(--ease-out-quart)",
                marginLeft: THUMB_SIZE + TRACK_PADDING * 2,
              }}
            >
              {phase === "success" ? "Approved ✓" : label}
            </span>
          </motion.span>

          {/* Keyboard progress ring overlay */}
          {keyProgress > 0 && (
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <div className="bg-background/60 flex h-9 w-9 items-center justify-center rounded-full backdrop-blur-sm">
                <KeyboardProgressRing progress={keyProgress} />
              </div>
            </div>
          )}

          {/* Draggable thumb */}
          <motion.div
            drag={!isEffectivelyDisabled ? "x" : false}
            dragConstraints={trackRef}
            dragElastic={0}
            dragMomentum={false}
            onDragEnd={onDragEnd}
            style={{
              x,
              position: "absolute",
              top: TRACK_PADDING,
              left: TRACK_PADDING,
              width: THUMB_SIZE,
              height: THUMB_SIZE,
              borderRadius: THUMB_SIZE / 2,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              border: "1px solid",
              cursor: isEffectivelyDisabled
                ? "not-allowed"
                : phase === "idle" || phase === "error"
                  ? "grab"
                  : "default",
              flexShrink: 0,
              zIndex: 10,
              boxShadow: "var(--shadow-control)",
              transition:
                "background-color var(--duration-fast) var(--ease-out-quart), border-color var(--duration-fast) var(--ease-out-quart)",
              ...thumbStyle,
            }}
            whileDrag={{ scale: 1.04, boxShadow: "var(--shadow-lift)" }}
          >
            {phase === "loading" ? (
              <Spinner />
            ) : phase === "success" ? (
              <motion.div
                initial={{ scale: 0, rotate: -45 }}
                animate={{ scale: 1, rotate: 0 }}
                transition={{ type: "spring", stiffness: 200, damping: 25 }}
              >
                <CheckIcon />
              </motion.div>
            ) : (
              <motion.div
                animate={phase === "idle" ? { x: [0, 3, 0] } : {}}
                transition={{
                  repeat: Infinity,
                  repeatDelay: 2,
                  duration: 0.28,
                  ease: "easeInOut",
                }}
              >
                <ChevronRightDouble />
              </motion.div>
            )}
          </motion.div>
        </div>
      )}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogTrigger
          render={<Button type="button" size="sm" variant="outline" />}
          disabled={isEffectivelyDisabled}
        >
          {phase === "loading"
            ? "Approving…"
            : phase === "success"
              ? "Approved"
              : "Approve all"}
        </DialogTrigger>
        <DialogPopup className="portal-dialog">
          <DialogHeader>
            <DialogTitle>Approve all files?</DialogTitle>
            <DialogDescription>
              Files awaiting review in this project will be marked as approved.
            </DialogDescription>
          </DialogHeader>
          <DialogFooter>
            <DialogClose render={<Button type="button" variant="outline" />}>
              Cancel
            </DialogClose>
            <Button
              type="button"
              disabled={isEffectivelyDisabled}
              onClick={() => {
                setConfirmOpen(false);
                void executeApproval();
              }}
            >
              Approve files
            </Button>
          </DialogFooter>
        </DialogPopup>
      </Dialog>
    </div>
  );
}
