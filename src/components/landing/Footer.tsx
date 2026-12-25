"use client";

import { motion } from "motion/react";
import Link from "next/link";

const FOOTER_LINKS = [
  { name: "Features", href: "#features" },
  { name: "Pricing", href: "#pricing" },
  { name: "How it works", href: "#how-it-works" },
  { name: "FAQ", href: "#faq" },
];

export function Footer() {
  return (
    <footer className="border-cs-line bg-cs-bg relative overflow-hidden border-t">
      <div className="pointer-events-none absolute inset-0 flex items-start justify-center pt-12 select-none">
        <motion.span
          animate={{ x: [0, 12, 0, -8, 0] }}
          transition={{ duration: 60, repeat: Infinity, ease: "linear" }}
          className="font-display text-cs-ink text-[clamp(80px,15vw,120px)] leading-none tracking-[-0.03em] italic opacity-[0.03]"
        >
          ClientSpace
        </motion.span>
      </div>

      <div className="relative mx-auto max-w-[960px] px-6 py-16">
        <p className="text-cs-ink-muted mb-12 max-w-xl font-sans text-[14px] leading-[1.7]">
          Quiet is the product. Forty-one teams have run ClientSpace for ninety
          days. None of them have asked to go back.
        </p>

        <div className="border-cs-line mb-12 border-b" />

        <nav
          aria-label="Footer"
          className="relative z-10 mb-12 flex flex-wrap gap-x-8 gap-y-4"
        >
          {FOOTER_LINKS.map((link) => (
            <Link
              key={link.name}
              href={link.href}
              className="text-cs-ink-muted hover:text-cs-ink font-sans text-[13px] transition-colors"
            >
              {link.name}
            </Link>
          ))}
        </nav>

        <div className="border-cs-line border-t pt-6">
          <span className="text-cs-faint font-mono text-[10px]">
            © {new Date().getFullYear()} ClientSpace. All rights reserved.
          </span>
        </div>
      </div>
    </footer>
  );
}
