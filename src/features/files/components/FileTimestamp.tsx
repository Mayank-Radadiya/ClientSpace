"use client";

import { formatDistanceToNow } from "date-fns";
import { useHydrated } from "@/hooks/useHydrated";

export function FileTimestamp({ value }: { value: string | Date }) {
  const hydrated = useHydrated();
  const date = new Date(value);
  const timestamp = date.toISOString();

  // A relative label can change between server rendering and hydration.
  return (
    <time dateTime={timestamp}>
      {hydrated
        ? formatDistanceToNow(date, { addSuffix: true })
        : timestamp.slice(0, 10)}
    </time>
  );
}
