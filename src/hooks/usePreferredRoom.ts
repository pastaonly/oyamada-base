'use client';

import { useEffect, useState } from "react";
import type { SpaceKey } from "@/constants/schedule";
import { fetchPreferredRoom } from "@/services/profile";

type LoadedRoom = { email: string; room: SpaceKey | null };

export function usePreferredRoom(email: string | null) {
  const [loaded, setLoaded] = useState<LoadedRoom | null>(null);

  useEffect(() => {
    if (!email) {
      return;
    }
    let isCancelled = false;
    fetchPreferredRoom(email)
      .catch((error) => {
        // 取得できなくても予約は使えるよう、未設定として扱う
        console.error("Failed to load preferred room", error);
        return null;
      })
      .then((room) => {
        if (!isCancelled) {
          setLoaded({ email, room });
        }
      });
    return () => {
      isCancelled = true;
    };
  }, [email]);

  const isLoading = loaded === null || loaded.email !== email;
  return { preferredRoom: isLoading ? null : loaded.room, isLoading };
}
