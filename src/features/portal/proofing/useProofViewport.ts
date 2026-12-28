import { useEffect, useRef, useState } from "react";

export function useProofViewport(pageCount: number) {
  const containerRef = useRef<HTMLDivElement>(null);
  const [width, setWidth] = useState(0);
  const [visiblePages, setVisiblePages] = useState<ReadonlySet<number>>(
    () => new Set([1]),
  );

  const hasWidth = width > 0;

  useEffect(() => {
    if (typeof ResizeObserver === "undefined") return;
    const container = containerRef.current;
    if (!container) return;
    const observer = new ResizeObserver(([entry]) => {
      if (entry) setWidth(Math.floor(entry.contentRect.width));
    });
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    const container = containerRef.current;
    if (
      !container ||
      !hasWidth ||
      !pageCount ||
      typeof IntersectionObserver === "undefined"
    )
      return;

    const observer = new IntersectionObserver(
      (entries) => {
        setVisiblePages((previous) => {
          const next = new Set(previous);
          for (const entry of entries) {
            const page = Number(
              (entry.target as HTMLElement).dataset.proofPage,
            );
            if (entry.isIntersecting) next.add(page);
            else next.delete(page);
          }
          return next;
        });
      },
      { root: container, rootMargin: "500px 0px" },
    );
    container
      .querySelectorAll("[data-proof-page]")
      .forEach((element) => observer.observe(element));
    return () => observer.disconnect();
  }, [pageCount, hasWidth]);

  return { containerRef, width, visiblePages };
}
