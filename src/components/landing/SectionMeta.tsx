export function SectionMeta({
  code,
  sheet,
  total,
  location = "US-EAST-1",
}: {
  code: string;
  sheet: string;
  total: string;
  location?: string;
}) {
  return (
    <div className="border-border mb-16 grid grid-cols-3 border-y px-6 py-3">
      <span className="text-muted-foreground font-mono text-[10px] tracking-[0.15em] uppercase">
        § {code}
      </span>
      <span className="text-muted-foreground text-center font-mono text-[10px] tracking-[0.15em] uppercase">
        MRD-2026.01 · SHEET {sheet}/{total}
      </span>
      <span className="text-muted-foreground text-right font-mono text-[10px] tracking-[0.15em] uppercase">
        FILED FROM {location} · 03:14 UTC
      </span>
    </div>
  );
}
