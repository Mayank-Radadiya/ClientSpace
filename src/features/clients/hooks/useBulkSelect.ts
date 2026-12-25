"use client";

import { useCallback, useRef, useState } from "react";

type UseBulkSelectOptions = {
  ids: string[];
};

export function useBulkSelect({ ids }: UseBulkSelectOptions) {
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const lastClickedRef = useRef<string | null>(null);

  const toggle = useCallback(
    (id: string, shiftHeld: boolean) => {
      const previousId = lastClickedRef.current;
      lastClickedRef.current = id;
      const from = shiftHeld && previousId ? ids.indexOf(previousId) : -1;
      const to = from >= 0 ? ids.indexOf(id) : -1;
      const range =
        to >= 0 ? ids.slice(Math.min(from, to), Math.max(from, to) + 1) : [id];

      setSelected((previous) => {
        const next = new Set(previous);
        const remove = range.every((rangeId) => previous.has(rangeId));
        for (const rangeId of range) {
          if (remove) next.delete(rangeId);
          else next.add(rangeId);
        }
        return next;
      });
    },
    [ids],
  );

  const selectAll = useCallback(() => {
    setSelected((previous) => new Set([...previous, ...ids]));
  }, [ids]);

  const clearAll = useCallback(() => {
    lastClickedRef.current = null;
    setSelected(new Set());
  }, []);

  const removeSelected = useCallback((removedIds: string[]) => {
    setSelected((previous) => {
      const next = new Set(previous);
      for (const id of removedIds) next.delete(id);
      return next;
    });
  }, []);

  const visibleSelectedCount = ids.filter((id) => selected.has(id)).length;

  return {
    selected,
    toggle,
    selectAll,
    clearAll,
    removeSelected,
    allSelected: ids.length > 0 && visibleSelectedCount === ids.length,
    someSelected: visibleSelectedCount > 0 && visibleSelectedCount < ids.length,
  };
}
