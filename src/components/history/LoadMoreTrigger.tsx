'use client';

import { useEffect, useRef } from "react";

// 画面の下端がこの距離まで近づいたら、続きを読み込む
const LOAD_AHEAD = "600px";

// 画面に近づいたときに onReach を1回呼ぶ。ページごとに key を変えて置き直す
export function LoadMoreTrigger({ onReach }: { onReach: () => void }) {
  const ref = useRef<HTMLParagraphElement>(null);

  useEffect(() => {
    const element = ref.current;
    if (!element) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting) {
          onReach();
        }
      },
      { rootMargin: `0px 0px ${LOAD_AHEAD} 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, [onReach]);

  return (
    <p ref={ref} role="status" className="py-10 text-center text-sm text-slate-500">
      読み込み中...
    </p>
  );
}
