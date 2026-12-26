/**
 * AuthLayoutStructure Component
 * ----------------------------
 * High-end professional SaaS centralized authentication layout.
 * Emphasizes absolute clarity, centered focus, and subtle depth.
 */

"use client";

import { ArrowLeft } from "lucide-react";
import Link from "next/link";
import { ThemeToggleButton } from "@/components/global/ThemeToggleButton";

interface AuthLayoutProps {
  children: React.ReactNode;
}

const AuthLayoutStructure = ({ children }: AuthLayoutProps) => {
  return (
    <div className="bg-background relative flex min-h-screen flex-col items-center justify-center p-4 transition-colors duration-300">
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 z-0 overflow-hidden"
      >
        {/* Subtle Grid with safari mask support */}
        <div
          className="absolute inset-0 bg-[linear-gradient(to_right,#8080800c_1px,transparent_1px),linear-gradient(to_bottom,#8080800c_1px,transparent_1px)] bg-[size:24px_24px]"
          style={{
            WebkitMaskImage:
              "radial-gradient(ellipse 90% 80% at 50% 0%, #000 60%, transparent 100%)",
            maskImage:
              "radial-gradient(ellipse 90% 80% at 50% 0%, #000 60%, transparent 100%)",
          }}
        />

        {/* Grid texture background */}
        <div className="bg-grid-small-black/[0.1] dark:bg-grid-small-white/[0.02] absolute inset-0 z-0" />
      </div>

      {/* Top Navigation Bar: Absolute Positioning */}
      <div className="absolute top-4 z-10 mx-auto flex w-full items-center justify-between px-10">
        <Link
          href="/"
          className="text-muted-foreground hover:text-foreground flex items-center gap-2 text-sm font-medium transition-colors duration-200"
        >
          <ArrowLeft className="h-4 w-4 transition-transform duration-200 hover:-translate-x-0.5" />
          <span>Back to site</span>
        </Link>
        <ThemeToggleButton />
      </div>

      {/* Main Content Area */}
      <div className="relative z-10 mx-auto w-full max-w-[450px]">
        {/* The Auth form injected here */}
        {children}
      </div>
    </div>
  );
};

export default AuthLayoutStructure;
