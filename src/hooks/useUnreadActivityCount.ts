'use client';

import { useEffect, useState } from "react";
import { subscribeUnreadActivityCount } from "@/services/commonsUnread";

export function useUnreadActivityCount(userId: string | null) {
  const [count, setCount] = useState(0);

  useEffect(() => {
    if (!userId) {
      return;
    }
    const unsubscribe = subscribeUnreadActivityCount(userId, setCount);
    return () => {
      unsubscribe();
      setCount(0);
    };
  }, [userId]);

  return count;
}
