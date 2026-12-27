"use client";
import { useRef } from "react";
import { ArrowLeft, ArrowRight } from "lucide-react";
import { Button } from "@/components/ui/button";

const actions = [
  [
    "File review",
    "Leave feedback",
    "Attach a comment to the file, then approve the version or ask for changes.",
  ],
  [
    "Contracts",
    "Check the agreement",
    "Open the signing link to read the terms and sign or decline.",
  ],
  [
    "Invoices",
    "Review the balance",
    "Download the invoice or pay online when the sender has connected Stripe.",
  ],
];

export function ClientActions() {
  const track = useRef<HTMLDivElement>(null);
  function scroll(direction: number) {
    const node = track.current;
    if (node?.firstElementChild)
      node.scrollBy({
        left: direction * (node.firstElementChild.clientWidth + 16),
      });
  }
  return (
    <section className="section-wrapper">
      <div className="mb-6 flex items-center justify-between gap-3">
        <h2 className="text-3xl font-semibold tracking-tight">
          What clients can do
        </h2>
        <div className="flex gap-1 sm:hidden">
          <Button
            variant="outline"
            size="icon"
            aria-label="Previous"
            onClick={() => scroll(-1)}
          >
            <ArrowLeft />
          </Button>
          <Button
            variant="outline"
            size="icon"
            aria-label="Next"
            onClick={() => scroll(1)}
          >
            <ArrowRight />
          </Button>
        </div>
      </div>
      <div ref={track} className="carousel-track">
        {actions.map(([area, title, detail]) => (
          <div
            key={area}
            className="bg-card min-h-52 w-full shrink-0 snap-start rounded-xl border p-5 sm:w-[calc((100%-2rem)/3)]"
          >
            <span className="text-muted-foreground text-sm">{area}</span>
            <h3 className="mt-4 font-semibold">{title}</h3>
            <p className="text-muted-foreground mt-2 text-sm leading-relaxed">
              {detail}
            </p>
          </div>
        ))}
      </div>
    </section>
  );
}
