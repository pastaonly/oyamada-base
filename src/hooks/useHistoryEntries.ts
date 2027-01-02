'use client';

import { useCallback, useMemo, useRef, useState } from "react";
import { fetchHistoryEntry, fetchHistoryPage, type HistoryCursor } from "@/services/history";
import type { HistoryEntry } from "@/types/history";

// 先頭から少しずつ読み込む。最初の1ページも loadMore で読み込む
export function useHistoryEntries() {
  const [loaded, setLoaded] = useState<HistoryEntry[]>([]);
  // 読み込んだページ数と、続きの位置。続きがなければ cursor は null
  const [progress, setProgress] = useState<{ pageCount: number; cursor: HistoryCursor | null }>({
    pageCount: 0,
    cursor: null,
  });
  const [hasError, setHasError] = useState(false);
  const isLoading = useRef(false);

  const { pageCount, cursor } = progress;
  const hasMore = pageCount === 0 || cursor !== null;

  const loadMore = useCallback(async () => {
    if (isLoading.current) {
      return;
    }
    isLoading.current = true;
    setHasError(false);
    try {
      const page = await fetchHistoryPage(cursor);
      setLoaded((current) => {
        // 登録や編集のあとに読み直した記録は、そちらのほうが新しい
        const ids = new Set(current.map((entry) => entry.id));
        return [...current, ...page.entries.filter((entry) => !ids.has(entry.id))];
      });
      setProgress({ pageCount: pageCount + 1, cursor: page.nextCursor });
    } catch (error) {
      console.error("Failed to load history entries", error);
      setHasError(true);
    } finally {
      isLoading.current = false;
    }
  }, [cursor, pageCount]);

  // 登録・編集・削除した記録だけを読み直す
  const refresh = useCallback(async (entryId: string) => {
    const entry = await fetchHistoryEntry(entryId);
    setLoaded((current) => [
      ...current.filter((item) => item.id !== entryId),
      ...(entry ? [entry] : []),
    ]);
  }, []);

  const entries = useMemo(() => {
    // まだ読み込んでいない古い日付の記録は、そこまで読み進めたときに出す
    const oldestDate: string = cursor?.get("date") ?? "";
    return loaded
      .filter((entry) => entry.date >= oldestDate)
      .sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
  }, [cursor, loaded]);

  return { entries, pageCount, hasMore, hasError, loadMore, refresh };
}
