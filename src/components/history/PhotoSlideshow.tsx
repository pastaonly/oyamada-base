'use client';

import Image from "next/image";
import clsx from "clsx";
import { useEffect, useRef, useState, type TouchEvent } from "react";
import type { HistoryPhoto } from "@/types/history";

type PhotoSlideshowProps = {
  photos: HistoryPhoto[];
  // 「2026年1月24日の写真」のような、写真の説明
  label: string;
  // 写真の拡大中など、自動で切り替えたくないときは false にする
  isAutoPlay: boolean;
  onOpen: (photoIndex: number) => void;
};

const INTERVAL_MS = 4000;
const SWIPE_DISTANCE = 40;
const MAX_DOTS = 8;
// 前後の写真をのぞかせながら端でも途切れず回すには、5枚分の場所がいる
const MIN_SLIDES = 5;

const ARROW_CLASS =
  "absolute top-1/2 z-20 flex h-8 w-8 -translate-y-1/2 items-center justify-center rounded-full bg-white/90 text-xl leading-none text-slate-700 shadow transition hover:bg-white";

export function PhotoSlideshow({ photos, label, isAutoPlay, onOpen }: PhotoSlideshowProps) {
  if (photos.length === 0) {
    return null;
  }
  if (photos.length === 1) {
    const [photo] = photos;
    return (
      <button
        type="button"
        onClick={() => onOpen(0)}
        className="mt-4 block w-full overflow-hidden rounded-xl"
      >
        <Image
          src={photo.thumbnailUrl ?? photo.url}
          alt={label}
          width={photo.width}
          height={photo.height}
          className="h-auto w-full"
          unoptimized
        />
      </button>
    );
  }
  return <Slideshow photos={photos} label={label} isAutoPlay={isAutoPlay} onOpen={onOpen} />;
}

// 中央に1枚を大きく、その両端に前後の写真を少しのぞかせる
function Slideshow({ photos, label, isAutoPlay, onOpen }: PhotoSlideshowProps) {
  const containerRef = useRef<HTMLDivElement>(null);
  const touchStartX = useRef<number | null>(null);
  const [position, setPosition] = useState(0);
  const [isStopped, setIsStopped] = useState(false);
  const [isInteracting, setIsInteracting] = useState(false);
  const [isVisible, setIsVisible] = useState(false);

  // 少ない枚数では同じ写真を繰り返し並べて、場所を埋める
  const slideCount = photos.length * Math.ceil(MIN_SLIDES / photos.length);
  // 写真が減って並びが短くなっても、範囲に収める
  const active = position % slideCount;
  const current = active % photos.length;
  const isPlaying = isAutoPlay && isVisible && !isStopped && !isInteracting;

  const move = (step: number) =>
    setPosition((value) => (value + step + slideCount) % slideCount);

  // 画面に見えている間だけ切り替える
  useEffect(() => {
    const container = containerRef.current;
    if (!container) {
      return;
    }
    const observer = new IntersectionObserver(
      ([entry]) => setIsVisible(entry.isIntersecting),
      { threshold: 0.5 },
    );
    observer.observe(container);
    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    // 端末で「視差効果を減らす」を選んでいる人には、自動で動かさない
    if (!isPlaying || window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      return;
    }
    const timer = setTimeout(
      () => setPosition((value) => (value + 1) % slideCount),
      INTERVAL_MS,
    );
    return () => clearTimeout(timer);
  }, [isPlaying, position, slideCount]);

  const handleTouchEnd = (event: TouchEvent) => {
    const distance = event.changedTouches[0].clientX - (touchStartX.current ?? 0);
    touchStartX.current = null;
    if (Math.abs(distance) >= SWIPE_DISTANCE) {
      move(distance > 0 ? -1 : 1);
    }
  };

  return (
    <div
      ref={containerRef}
      role="group"
      aria-roledescription="スライドショー"
      aria-label={label}
      className="mt-4"
      onPointerEnter={(event) => setIsInteracting(event.pointerType === "mouse")}
      onPointerLeave={() => setIsInteracting(false)}
    >
      <div
        className="relative -mx-5 aspect-[3/2] touch-pan-y overflow-hidden"
        onTouchStart={(event) => {
          touchStartX.current = event.touches[0].clientX;
        }}
        onTouchEnd={handleTouchEnd}
      >
        {Array.from({ length: slideCount }, (_, slide) => {
          const half = Math.floor(slideCount / 2);
          // 中央を0として、左は負、右は正
          const offset = ((slide - active + slideCount + half) % slideCount) - half;
          const photoIndex = slide % photos.length;
          const photo = photos[photoIndex];
          const isCurrent = offset === 0;
          return (
            <button
              key={slide}
              type="button"
              onClick={() => (isCurrent ? onOpen(photoIndex) : move(offset))}
              aria-hidden={!isCurrent}
              tabIndex={isCurrent ? 0 : -1}
              style={{ transform: `translateX(${offset * 97}%) scale(${isCurrent ? 1 : 0.9})` }}
              className={clsx(
                "absolute inset-y-0 left-[13%] w-[74%] overflow-hidden rounded-xl transition duration-700 ease-out motion-reduce:transition-none",
                isCurrent ? "z-10 shadow-md" : "opacity-60",
                Math.abs(offset) > 1 && "invisible",
              )}
            >
              <Image
                src={photo.thumbnailUrl ?? photo.url}
                alt={`${label}${photoIndex + 1}`}
                width={photo.width}
                height={photo.height}
                className="h-full w-full object-cover"
                unoptimized
              />
            </button>
          );
        })}
        <button
          type="button"
          onClick={() => move(-1)}
          aria-label="前の写真"
          className={`${ARROW_CLASS} left-1`}
        >
          ‹
        </button>
        <button
          type="button"
          onClick={() => move(1)}
          aria-label="次の写真"
          className={`${ARROW_CLASS} right-1`}
        >
          ›
        </button>
      </div>
      <div className="mt-3 flex items-center justify-center gap-3 text-xs text-slate-500">
        {photos.length <= MAX_DOTS && (
          <span aria-hidden="true" className="flex gap-1.5">
            {photos.map((photo, index) => (
              <span
                key={photo.id}
                className={clsx(
                  "h-1.5 rounded-full transition-all",
                  index === current ? "w-4 bg-blue-600" : "w-1.5 bg-slate-300",
                )}
              />
            ))}
          </span>
        )}
        <span>
          {current + 1} / {photos.length}
        </span>
        <button
          type="button"
          onClick={() => setIsStopped((value) => !value)}
          className="transition hover:text-blue-600"
        >
          {isStopped ? "自動再生" : "停止"}
        </button>
      </div>
    </div>
  );
}
