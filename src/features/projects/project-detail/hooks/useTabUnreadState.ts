// src/features/projects/project-detail/hooks/useTabUnreadState.ts
// localStorage-based per-tab visited tracking for unread dot indicators.
// The server snapshot renders tabs without unread dots.

import { useState, useSyncExternalStore, useCallback } from "react";

function storageKey(projectId: string, tabName: string): string {
  return `cs_tab_${projectId}_${tabName}`;
}

/**
 * Tracks whether a tab has unread content since the user last visited it.
 *
 * @param projectId - The project ID
 * @param tabName - The tab name (e.g., "milestones", "files")
 * @param latestTimestamp - ISO timestamp of the most recent activity for this tab's content
 * @returns [hasUnread, markAsRead] — boolean + callback to clear the unread state
 */
export function useTabUnreadState(
  projectId: string,
  tabName: string,
  latestTimestamp: string | null,
): [boolean, () => void] {
  const key = storageKey(projectId, tabName);
  const [lastRead, setLastRead] = useState<{
    key: string;
    timestamp: string | null;
  } | null>(null);
  const hasUnread = useSyncExternalStore(
    subscribe,
    () => {
      if (!latestTimestamp) return false;
      try {
        const lastVisit = localStorage.getItem(key);
        return (
          !lastVisit || Date.parse(latestTimestamp) > Date.parse(lastVisit)
        );
      } catch {
        return false;
      }
    },
    () => false,
  );

  const markAsRead = useCallback(() => {
    try {
      localStorage.setItem(key, new Date().toISOString());
      setLastRead({ key, timestamp: latestTimestamp });
    } catch {
      // Ignore unavailable storage.
    }
  }, [key, latestTimestamp]);

  const markedAsRead =
    lastRead?.key === key && lastRead.timestamp === latestTimestamp;
  return [hasUnread && !markedAsRead, markAsRead];
}

function subscribe(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}
