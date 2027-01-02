'use client';

import Image from "next/image";
import { useEffect } from "react";
import { createPortal } from "react-dom";
import type { HistoryPhoto } from "@/types/history";

type HistoryPhotoViewerProps = {
  photos: HistoryPhoto[];
  index: number;
  title: string;
  canDelete: (photo: HistoryPhoto) => boolean;
  onMove: (index: number) => void;
  onDelete: (photo: HistoryPhoto) => void;
  onClose: () => void;
};

const ARROW_CLASS =
  "absolute top-1/2 flex h-11 w-11 -translate-y-1/2 items-center justify-center rounded-full bg-black/50 text-2xl text-white transition hover:bg-black/80";

export function HistoryPhotoViewer({
  photos,
  index,
  title,
  canDelete,
  onMove,
  onDelete,
  onClose,
}: HistoryPhotoViewerProps) {
  const photo = photos[index];
  const hasPrevious = index > 0;
  const hasNext = index < photos.length - 1;

  useEffect(() => {
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        onClose();
      } else if (event.key === "ArrowLeft" && hasPrevious) {
        onMove(index - 1);
      } else if (event.key === "ArrowRight" && hasNext) {
        onMove(index + 1);
      }
    };
    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [hasNext, hasPrevious, index, onClose, onMove]);

  return createPortal(
    <div
      className="fixed inset-0 z-[260] flex flex-col bg-black/90 text-white"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <div className="flex items-center justify-between gap-4 px-4 py-3 text-sm">
        <span>
          {title}（{index + 1} / {photos.length}）
        </span>
        <div className="flex shrink-0 items-center gap-4 whitespace-nowrap">
          {canDelete(photo) && (
            <button
              type="button"
              onClick={() => onDelete(photo)}
              className="text-rose-300 transition hover:text-rose-200"
            >
              写真を削除
            </button>
          )}
          <button
            type="button"
            onClick={onClose}
            autoFocus
            className="rounded-full border border-white/50 px-4 py-1.5 transition hover:bg-white/10"
          >
            閉じる
          </button>
        </div>
      </div>
      <div className="relative min-h-0 flex-1" onClick={onClose}>
        {/* 原寸を読み込む間は、一覧で読み込み済みの小さい写真を見せる */}
        {photo.thumbnailUrl && (
          <Image
            key={`${photo.id}-thumbnail`}
            src={photo.thumbnailUrl}
            alt=""
            fill
            className="object-contain p-2"
            unoptimized
          />
        )}
        <Image
          key={photo.id}
          src={photo.url}
          alt={`${title}${index + 1}`}
          fill
          className="object-contain p-2"
          unoptimized
        />
        {hasPrevious && (
          <button
            type="button"
            aria-label="前の写真"
            onClick={(event) => {
              event.stopPropagation();
              onMove(index - 1);
            }}
            className={`${ARROW_CLASS} left-3`}
          >
            ‹
          </button>
        )}
        {hasNext && (
          <button
            type="button"
            aria-label="次の写真"
            onClick={(event) => {
              event.stopPropagation();
              onMove(index + 1);
            }}
            className={`${ARROW_CLASS} right-3`}
          >
            ›
          </button>
        )}
      </div>
    </div>,
    document.body,
  );
}
