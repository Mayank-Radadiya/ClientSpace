"use client";

import { useEffect } from "react";
import type Lenis from "lenis";
import { useReducedMotion } from "motion/react";
import { Navbar } from "@/components/landing/Navbar";
import { Footer } from "@/components/landing/Footer";

export default function MarketingLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  const reduced = useReducedMotion();

  useEffect(() => {
    if (reduced !== false) return;

    let cancelled = false;
    let lenis: Lenis | undefined;
    let frame: number | undefined;

    import("lenis").then((mod) => {
      if (cancelled) return;

      const instance = new mod.default({
        duration: 1.1,
        easing: (t: number) => Math.min(1, 1.001 - Math.pow(2, -10 * t)),
        orientation: "vertical",
        gestureOrientation: "vertical",
        smoothWheel: true,
        wheelMultiplier: 1,
        touchMultiplier: 1.5,
      });

      lenis = instance;
      function raf(time: number) {
        instance.raf(time);
        frame = requestAnimationFrame(raf);
      }
      frame = requestAnimationFrame(raf);
    });

    return () => {
      cancelled = true;
      if (frame !== undefined) cancelAnimationFrame(frame);
      lenis?.destroy();
    };
  }, [reduced]);

  return (
    <div className="landing cs-noise selection:bg-cs-accent/20 flex min-h-screen flex-col antialiased">
      <Navbar />
      <main className="flex-1">{children}</main>
      <Footer />
    </div>
  );
}
