import { useCallback, useEffect, useRef } from "react";

export type PinPosition = { x: number; y: number; page: number | null };

export function ProofPinTarget({
  page,
  onPlace,
}: {
  page: number | null;
  onPlace: (pin: PinPosition) => void;
}) {
  const overlay = useRef<HTMLButtonElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const touchStart = useRef<{ x: number; y: number } | null>(null);
  const suppressTouchClick = useRef(false);

  const cancelTouch = useCallback(() => {
    if (timer.current) clearTimeout(timer.current);
    timer.current = null;
    touchStart.current = null;
  }, []);

  useEffect(() => {
    const viewport = overlay.current?.closest("[data-proof-viewport]");
    function onScroll() {
      if (touchStart.current) suppressTouchClick.current = true;
      cancelTouch();
    }
    viewport?.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      viewport?.removeEventListener("scroll", onScroll);
      cancelTouch();
    };
  }, [cancelTouch]);

  function placePin(rect: DOMRect, clientX: number, clientY: number) {
    if (rect.width === 0 || rect.height === 0) return;
    function normalize(position: number, start: number, size: number) {
      return Math.max(
        0,
        Math.min(Math.round(((position - start) / size) * 10000) / 100, 100),
      );
    }
    onPlace({
      x: normalize(clientX, rect.left, rect.width),
      y: normalize(clientY, rect.top, rect.height),
      page,
    });
  }

  function click(event: React.MouseEvent<HTMLButtonElement>) {
    if (event.detail !== 0 && suppressTouchClick.current) {
      suppressTouchClick.current = false;
      return;
    }
    const rect = event.currentTarget.getBoundingClientRect();
    const x = event.detail === 0 ? rect.left + rect.width / 2 : event.clientX;
    const y = event.detail === 0 ? rect.top + rect.height / 2 : event.clientY;
    placePin(rect, x, y);
  }

  function startTouch(event: React.TouchEvent<HTMLButtonElement>) {
    cancelTouch();
    suppressTouchClick.current = false;
    const touch = event.touches[0];
    if (!touch || event.touches.length !== 1) return;

    const { clientX, clientY } = touch;
    const rect = event.currentTarget.getBoundingClientRect();
    touchStart.current = { x: clientX, y: clientY };
    timer.current = setTimeout(() => {
      suppressTouchClick.current = true;
      placePin(rect, clientX, clientY);
      cancelTouch();
    }, 500);
  }

  function moveTouch(event: React.TouchEvent<HTMLButtonElement>) {
    const touch = event.touches[0];
    const start = touchStart.current;
    if (
      touch &&
      start &&
      (event.touches.length !== 1 ||
        Math.hypot(touch.clientX - start.x, touch.clientY - start.y) > 8)
    ) {
      suppressTouchClick.current = true;
      cancelTouch();
    }
  }

  return (
    <button
      ref={overlay}
      type="button"
      aria-label={
        page === null
          ? "Add feedback pin on asset"
          : `Add feedback pin on page ${page}`
      }
      className="focus-visible:ring-ring/70 absolute inset-0 z-20 cursor-crosshair appearance-none bg-transparent p-0 focus-visible:ring-2 focus-visible:outline-none focus-visible:ring-inset"
      onClick={click}
      onTouchStart={startTouch}
      onTouchMove={moveTouch}
      onTouchEnd={cancelTouch}
      onTouchCancel={cancelTouch}
    />
  );
}
