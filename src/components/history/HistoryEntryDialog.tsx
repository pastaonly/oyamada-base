'use client';

/* eslint-disable @next/next/no-img-element */

import { useEffect, useRef, useState, type ChangeEvent, type FormEvent } from "react";
import { createPortal } from "react-dom";
import type { HistoryEntry, HistoryEntryInput, HistoryPhoto } from "@/types/history";
import { formatISODate } from "@/utils/date";
import { ACCEPTED_PHOTO_TYPES, MAX_PHOTO_SIZE_MB, validatePhotoFiles } from "@/utils/photoFile";

const MAX_COMMENT_LENGTH = 2000;

type HistoryEntryDialogProps = {
  // null のときは新しく登録する
  entry: HistoryEntry | null;
  onSubmit: (input: HistoryEntryInput) => Promise<void>;
  onClose: () => void;
};

export function HistoryEntryDialog({ entry, onSubmit, onClose }: HistoryEntryDialogProps) {
  const today = formatISODate(new Date());
  const [date, setDate] = useState(entry?.date ?? today);
  const [comment, setComment] = useState(entry?.comment ?? "");
  const [newPhotos, setNewPhotos] = useState<{ file: File; url: string }[]>([]);
  const [removedPhotos, setRemovedPhotos] = useState<HistoryPhoto[]>([]);
  const [isSaving, setIsSaving] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const createdUrls = useRef<string[]>([]);

  useEffect(() => {
    const urls = createdUrls.current;
    return () => urls.forEach((url) => URL.revokeObjectURL(url));
  }, []);

  const photos = [
    ...(entry?.photos ?? [])
      .filter((photo) => !removedPhotos.some((removed) => removed.id === photo.id))
      .map((photo) => ({
        key: photo.id,
        url: photo.thumbnailUrl ?? photo.url,
        onRemove: () => setRemovedPhotos((current) => [...current, photo]),
      })),
    ...newPhotos.map(({ url }) => ({
      key: url,
      url,
      onRemove: () => setNewPhotos((current) => current.filter((photo) => photo.url !== url)),
    })),
  ];

  const handleFileChange = (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    // 同じ写真を選び直せるように空にする
    event.target.value = "";
    const photoError = validatePhotoFiles([...newPhotos.map((photo) => photo.file), ...files]);
    setErrorMessage(photoError);
    if (!photoError) {
      const added = files.map((file) => ({ file, url: URL.createObjectURL(file) }));
      createdUrls.current.push(...added.map((photo) => photo.url));
      setNewPhotos((current) => [...current, ...added]);
    }
  };

  const handleSubmit = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmed = comment.trim();
    if (!trimmed) {
      setErrorMessage("コメントを入力してください");
      return;
    }
    setIsSaving(true);
    setErrorMessage(null);
    try {
      await onSubmit({
        date,
        comment: trimmed,
        newPhotos: newPhotos.map((photo) => photo.file),
        removedPhotos,
      });
      onClose();
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "保存に失敗しました");
      setIsSaving(false);
    }
  };

  const title = entry ? "ヒストリーを編集" : "ヒストリーに登録";

  return createPortal(
    <div
      className="fixed inset-0 z-[260] flex items-center justify-center bg-black/60 px-4 py-6"
      role="dialog"
      aria-modal="true"
      aria-label={title}
    >
      <form
        onSubmit={handleSubmit}
        className="flex max-h-[90vh] w-full max-w-xl flex-col overflow-hidden rounded-3xl bg-white shadow-2xl"
      >
        <h2 className="border-b border-slate-100 px-6 py-4 text-lg font-semibold text-slate-900">
          {title}
        </h2>
        <div className="grid flex-1 gap-5 overflow-y-auto px-6 py-5">
          <label className="grid gap-2 text-sm font-medium text-slate-700">
            年月日
            <input
              type="date"
              value={date}
              onChange={(event) => setDate(event.target.value)}
              min="1000-01-01"
              max={today}
              required
              disabled={isSaving}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <label className="grid gap-2 text-sm font-medium text-slate-700">
            コメント
            <textarea
              value={comment}
              onChange={(event) => setComment(event.target.value)}
              rows={5}
              maxLength={MAX_COMMENT_LENGTH}
              required
              disabled={isSaving}
              className="w-full rounded-xl border border-slate-300 px-3 py-2 text-sm font-normal focus:border-blue-500 focus:outline-none focus:ring-2 focus:ring-blue-100"
            />
          </label>
          <div className="grid gap-2">
            <span className="text-sm font-medium text-slate-700">写真（任意・複数可）</span>
            {photos.length > 0 && (
              <ul className="grid grid-cols-3 gap-2">
                {photos.map((photo, index) => (
                  <li key={photo.key} className="relative">
                    <img
                      src={photo.url}
                      alt={`登録する写真${index + 1}`}
                      className="aspect-square w-full rounded-xl border border-slate-200 object-cover"
                    />
                    <button
                      type="button"
                      onClick={photo.onRemove}
                      disabled={isSaving}
                      aria-label={`写真${index + 1}を外す`}
                      className="absolute right-1 top-1 flex h-7 w-7 items-center justify-center rounded-full bg-black/60 text-base leading-none text-white transition hover:bg-black/80"
                    >
                      ×
                    </button>
                  </li>
                ))}
              </ul>
            )}
            <div className="flex flex-wrap items-center gap-4">
              <label className="cursor-pointer rounded-xl border border-dashed border-slate-300 px-4 py-2 text-sm text-slate-600 transition focus-within:border-blue-400 hover:border-blue-400 hover:text-blue-600">
                <input
                  type="file"
                  accept={ACCEPTED_PHOTO_TYPES.join(",")}
                  multiple
                  onChange={handleFileChange}
                  disabled={isSaving}
                  className="sr-only"
                />
                写真を選択
              </label>
              <span className="text-xs text-slate-500">
                JPEG / PNG / HEIC（1枚 {MAX_PHOTO_SIZE_MB}MB まで）
              </span>
            </div>
          </div>
          {errorMessage && (
            <p role="alert" className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-600">
              {errorMessage}
            </p>
          )}
        </div>
        <div className="flex justify-end gap-3 border-t border-slate-100 px-6 py-4">
          <button
            type="button"
            onClick={onClose}
            disabled={isSaving}
            className="rounded-full border border-slate-300 px-5 py-2 text-sm font-semibold text-slate-600 transition hover:border-slate-400 disabled:opacity-60"
          >
            キャンセル
          </button>
          <button
            type="submit"
            disabled={isSaving}
            className="rounded-full bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
          >
            {isSaving ? "保存中..." : entry ? "更新する" : "登録する"}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
