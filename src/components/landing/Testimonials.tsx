"use client";

import { useRef } from "react";
import { motion, useReducedMotion } from "motion/react";
import { SectionMeta } from "./SectionMeta";

const testimonials = [
  {
    num: "01",
    name: "Yasmin O.",
    role: "Design Director",
    company: "Nova Studio",
    date: "Q1 2026",
    quote:
      "No more burning a Friday afternoon exporting and emailing files. It sounds small, but it changed how we spend our week.",
    gradient: "from-cs-bg-raised via-cs-bg to-cs-bg",
  },
  {
    num: "02",
    name: "Marcus T.",
    role: "Founder",
    company: "Form & Function Co.",
    date: "Q1 2026",
    quote:
      "We had clients in Basecamp, Trello, and two different Slack workspaces. This is the first thing that actually replaced all of it.",
    gradient: "from-cs-accent/15 via-cs-bg to-cs-bg",
  },
  {
    num: "03",
    name: "Priya K.",
    role: "Studio Director",
    company: "Halcyon Creative",
    date: "Q1 2026",
    quote:
      "For the first time, our clients feel like they're inside a real product, not a shared folder. That alone changed how prospects see us before we've done any work.",
    gradient: "from-cs-bg-raised via-cs-bg to-cs-bg",
  },
];

export function Testimonials() {
  const scrollRef = useRef<HTMLDivElement>(null);
  const reducedMotion = useReducedMotion();

  const scroll = (dir: "left" | "right") => {
    if (!scrollRef.current) return;
    scrollRef.current.scrollBy({
      left: dir === "left" ? -396 : 396,
      behavior: "smooth",
    });
  };

  return (
    <section className="section-wrapper">
      <SectionMeta
        code="3 INTERVIEWS · Q1 2026"
        sheet="1"
        total="1"
        location="PHOTOGRAPHS BY THE CUSTOMER · USED WITH PERMISSION · ISSUE 01 · SPRING 2026"
      />

      <h2 className="font-display mt-16 mb-12 text-[clamp(32px,5vw,64px)] leading-[1] tracking-[-0.01em] italic">
        <span className="text-cs-ink">Quieter, </span>
        <span className="text-cs-faint">
          according to the teams who&apos;ve used it
        </span>
        <br />
        <span className="text-cs-faint">for a full quarter.</span>
      </h2>

      <div className="relative">
        <div ref={scrollRef} className="carousel-track pb-4">
          {testimonials.map((t, i) => (
            <motion.div
              key={t.num}
              initial={false}
              whileInView={{ x: reducedMotion ? 0 : [24, 0] }}
              viewport={{ once: true, amount: 0.1 }}
              transition={{
                duration: reducedMotion ? 0 : 0.5,
                delay: reducedMotion ? 0 : i * 0.1,
              }}
              className="scroll-snap-align-start border-cs-line-strong relative flex min-h-[280px] w-[min(380px,calc(100vw-3rem))] flex-shrink-0 flex-col justify-between gap-6 overflow-hidden border p-6"
            >
              <div
                className={`pointer-events-none absolute inset-0 bg-gradient-to-br ${t.gradient} opacity-60`}
              />
              <div className="relative z-10">
                <span className="font-data text-cs-ink text-[10px]">
                  ● № {t.num}
                </span>
              </div>
              <div className="from-cs-bg via-cs-bg/80 pointer-events-none absolute inset-0 bg-gradient-to-t to-transparent" />
              <div className="relative z-10">
                <div className="text-cs-ink-muted mb-2 text-[20px] leading-none">
                  ❝
                </div>
                <p className="text-cs-ink mb-4 text-[14px] leading-[1.6] italic">
                  {t.quote}
                </p>
                <div className="font-data text-cs-ink-muted text-[10px] leading-relaxed">
                  {t.name} · {t.role} · {t.company} · FILED · {t.date} · FRAME{" "}
                  {t.num}/{testimonials.length.toString().padStart(2, "0")}
                </div>
              </div>
            </motion.div>
          ))}
        </div>

        <div className="mt-6 flex items-center justify-between">
          <div className="flex gap-3">
            {testimonials.map((t, i) => (
              <button
                key={t.num}
                onClick={() =>
                  scrollRef.current?.scrollTo({
                    left: i * 396,
                    behavior: "smooth",
                  })
                }
                className="bg-muted-foreground hover:bg-cs-line-strong h-[2px] w-8 transition-colors"
                aria-label={`Go to testimonial ${i + 1}`}
              />
            ))}
          </div>
          <div className="flex gap-3">
            <button
              onClick={() => scroll("left")}
              className="border-cs-line-strong font-data text-cs-ink-muted hover:border-cs-faint hover:text-cs-accent-ink flex h-8 w-8 items-center justify-center border text-[12px] transition-all duration-200"
              aria-label="Previous"
            >
              ←
            </button>
            <button
              onClick={() => scroll("right")}
              className="border-cs-line-strong font-data text-cs-ink-muted hover:border-cs-faint hover:text-cs-accent-ink flex h-8 w-8 items-center justify-center border text-[12px] transition-all duration-200"
              aria-label="Next"
            >
              →
            </button>
          </div>
        </div>
      </div>
    </section>
  );
}
