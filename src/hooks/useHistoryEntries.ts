'use client';

import { useEffect, useState } from "react";
import { subscribeHistoryEntries } from "@/services/history";
import type { HistoryEntry } from "@/types/history";

export function useHistoryEntries() {
  const [entries, setEntries] = useState<HistoryEntry[] | null>(null);
  const [hasError, setHasError] = useState(false);

  useEffect(
    () =>
      subscribeHistoryEntries(
        (list) => {
          setEntries(list);
          setHasError(false);
        },
        (error) => {
          console.error("Failed to subscribe history entries", error);
          setHasError(true);
        },
      ),
    [],
  );

  return { entries: entries ?? [], isLoading: entries === null && !hasError, hasError };
}
