"use client";

import { motion, useScroll, useTransform } from "motion/react";
import { Button } from "@/components/ui/button";
import { DashboardPreview } from "./DashboardPreview";
import { ArrowRight } from "lucide-react";
import Link from "next/link";
import { useRef, useSyncExternalStore } from "react";

const MOTION_QUERY = "(prefers-reduced-motion: no-preference)";

function subscribeToMotionPreference(onChange: () => void) {
  const query = window.matchMedia(MOTION_QUERY);
  query.addEventListener("change", onChange);
  return () => query.removeEventListener("change", onChange);
}

function motionPreference() {
  return window.matchMedia(MOTION_QUERY).matches;
}

// Start with static content on the server and through hydration.
const initialMotionPreference = () => false;

export function Hero() {
  const ref = useRef<HTMLElement>(null);
  const motionEnabled = useSyncExternalStore(
    subscribeToMotionPreference,
    motionPreference,
    initialMotionPreference,
  );

  const { scrollYProgress } = useScroll({
    target: ref,
    offset: ["start start", "end start"],
  });
  const copyProgress = useTransform(() =>
    motionEnabled ? scrollYProgress.get() : 0,
  );
  const copyOpacity = useTransform(copyProgress, [0, 0.55], [1, 0.97]);
  const copyScale = useTransform(copyProgress, [0, 0.55], [1, 0.965]);

  return (
    <section
      ref={ref}
      id="hero"
      className="mx-auto max-w-6xl px-4 pt-14 pb-14 sm:px-6 md:pt-20 md:pb-20"
    >
      <div className="mx-auto max-w-5xl text-center">
        <motion.div style={{ opacity: copyOpacity, scale: copyScale }}>
          <h1 className="text-[clamp(2.25rem,5.5vw,4.25rem)] leading-[1.05] font-semibold tracking-[-0.05em] text-balance">
            Manage client projects, reviews and invoices in one place.
          </h1>
          <p className="text-muted-foreground mx-auto mt-6 max-w-xl text-base leading-relaxed text-balance sm:text-lg">
            Share files for feedback, track milestones and let clients pay
            eligible invoices through your portal.
          </p>
        </motion.div>
        <div className="mt-8 flex justify-center gap-3">
          <Button asChild size="lg" className="pointer-coarse:min-h-11">
            <Link href="/sign-up">
              Sign up <ArrowRight aria-hidden="true" />
            </Link>
          </Button>
          <Button
            asChild
            variant="outline"
            size="lg"
            className="pointer-coarse:min-h-11"
          >
            <a href="#how-it-works">See how it works</a>
          </Button>
        </div>
      </div>
      <DashboardPreview />
    </section>
  );
}
