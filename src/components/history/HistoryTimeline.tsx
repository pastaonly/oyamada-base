'use client';

import clsx from "clsx";
import { AddPhotosButton } from "@/components/history/AddPhotosButton";
import { PhotoSlideshow } from "@/components/history/PhotoSlideshow";
import type { HistoryEntry } from "@/types/history";
import { formatJapaneseDate } from "@/utils/date";

type HistoryTimelineProps = {
  entries: HistoryEntry[];
  // 写真を自動で切り替えるか
  isAutoPlay: boolean;
  canEdit: (entry: HistoryEntry) => boolean;
  onEdit: (entry: HistoryEntry) => void;
  onDelete: (entry: HistoryEntry) => void;
  onAddPhotos: (entry: HistoryEntry, files: File[]) => Promise<void>;
  onOpenPhoto: (entry: HistoryEntry, photoIndex: number) => void;
};

// 中央の線をはさんで、日付とカードを左右交互に並べる。スマホでは線を左に寄せて1列にする
export function HistoryTimeline({
  entries,
  isAutoPlay,
  canEdit,
  onEdit,
  onDelete,
  onAddPhotos,
  onOpenPhoto,
}: HistoryTimelineProps) {
  return (
    <ol className="relative space-y-8 before:absolute before:inset-y-0 before:left-2 before:w-0.5 before:-translate-x-1/2 before:bg-slate-200 md:space-y-10 md:before:left-1/2">
      {entries.map((entry, index) => {
        const isCardLeft = index % 2 === 0;
        const dateLabel = formatJapaneseDate(entry.date);
        return (
          <li
            key={entry.id}
            className="relative grid gap-2 pl-8 md:grid-cols-2 md:items-start md:gap-x-14 md:pl-0"
          >
            <span
              aria-hidden="true"
              className="absolute left-2 top-1.5 h-3.5 w-3.5 -translate-x-1/2 rounded-full border-2 border-white bg-blue-600 ring-2 ring-slate-200 md:left-1/2"
            />
            <time
              dateTime={entry.date}
              className={clsx(
                "text-base font-semibold text-slate-600",
                isCardLeft ? "md:order-2" : "md:text-right",
              )}
            >
              {dateLabel}
            </time>
            <div
              className={clsx(
                "min-w-0 rounded-2xl border border-slate-200 bg-white p-5 shadow-sm",
                isCardLeft && "md:order-1",
              )}
            >
              <p className="whitespace-pre-wrap break-words text-sm leading-relaxed text-slate-700">
                {entry.comment}
              </p>
              <PhotoSlideshow
                photos={entry.photos}
                label={`${dateLabel}の写真`}
                isAutoPlay={isAutoPlay}
                onOpen={(photoIndex) => onOpenPhoto(entry, photoIndex)}
              />
              <div className="mt-3 flex flex-wrap items-center justify-end gap-x-4 gap-y-2 text-xs font-medium">
                <AddPhotosButton
                  label={`${dateLabel}の記録に写真を追加`}
                  onAdd={(files) => onAddPhotos(entry, files)}
                />
                {canEdit(entry) && (
                  <>
                    <button
                      type="button"
                      onClick={() => onEdit(entry)}
                      aria-label={`${dateLabel}の記録を編集`}
                      className="text-slate-500 transition hover:text-blue-600"
                    >
                      編集
                    </button>
                    <button
                      type="button"
                      onClick={() => onDelete(entry)}
                      aria-label={`${dateLabel}の記録を削除`}
                      className="text-slate-500 transition hover:text-rose-600"
                    >
                      削除
                    </button>
                  </>
                )}
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
