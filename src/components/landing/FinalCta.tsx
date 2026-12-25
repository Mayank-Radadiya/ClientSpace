import Link from "next/link";
import { SectionMeta } from "./SectionMeta";

export function FinalCta() {
  return (
    <section className="cs-section">
      <div className="cs-container max-w-3xl text-center">
        <SectionMeta
          code="SIGNAL · CLOSING"
          sheet="1"
          total="1"
          location="TRANSMISSION · 2026.04"
        />

        <blockquote className="font-display text-cs-ink mt-12 text-[clamp(20px,3vw,32px)] leading-[1.2] tracking-[-0.01em] italic">
          &ldquo;Quiet is the product. Forty-one teams have run ClientSpace for
          ninety days. None of them have asked to go back.&rdquo;
        </blockquote>

        <Link
          href="/sign-up"
          className="bg-cs-cta-bg text-cs-cta-text focus-visible:outline-cs-ink mt-10 inline-flex min-h-11 items-center rounded-full px-6 text-sm font-semibold transition-opacity hover:opacity-90 focus-visible:outline-2 focus-visible:outline-offset-4"
        >
          Sign up
        </Link>
      </div>
    </section>
  );
}
