'use client';

import { useState, type ChangeEvent } from "react";
import { ACCEPTED_PHOTO_TYPES, validatePhotoFiles } from "@/utils/photoFile";

type AddPhotosButtonProps = {
  label: string;
  onAdd: (files: File[]) => Promise<void>;
};

// 写真を選ぶとすぐに追加する
export function AddPhotosButton({ label, onAdd }: AddPhotosButtonProps) {
  const [isAdding, setIsAdding] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const handleChange = async (event: ChangeEvent<HTMLInputElement>) => {
    const files = Array.from(event.target.files ?? []);
    event.target.value = "";
    if (files.length === 0) {
      return;
    }
    const photoError = validatePhotoFiles(files);
    setErrorMessage(photoError);
    if (photoError) {
      return;
    }
    setIsAdding(true);
    try {
      await onAdd(files);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "写真の追加に失敗しました");
    } finally {
      setIsAdding(false);
    }
  };

  return (
    <>
      {errorMessage && (
        <p role="alert" className="w-full rounded-xl bg-rose-50 px-3 py-2 text-rose-600">
          {errorMessage}
        </p>
      )}
      <label className="relative mr-auto cursor-pointer rounded text-blue-600 transition focus-within:ring-2 focus-within:ring-blue-200 hover:text-blue-700">
        <input
          type="file"
          accept={ACCEPTED_PHOTO_TYPES.join(",")}
          multiple
          onChange={handleChange}
          disabled={isAdding}
          aria-label={label}
          className="sr-only"
        />
        {isAdding ? "写真を追加中..." : "＋ 写真を追加"}
      </label>
    </>
  );
}
