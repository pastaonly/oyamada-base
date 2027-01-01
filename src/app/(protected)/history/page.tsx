'use client';

import { useState } from "react";
import { HistoryEntryDialog } from "@/components/history/HistoryEntryDialog";
import { HistoryPhotoViewer } from "@/components/history/HistoryPhotoViewer";
import { HistoryTimeline } from "@/components/history/HistoryTimeline";
import { useHistoryEntries } from "@/hooks/useHistoryEntries";
import { useUserProfile } from "@/hooks/useUserProfile";
import {
  addHistoryPhotos,
  createHistoryEntry,
  deleteHistoryEntry,
  deleteHistoryPhoto,
  updateHistoryEntry,
} from "@/services/history";
import type { HistoryEntry, HistoryEntryInput, HistoryPhoto } from "@/types/history";
import { formatJapaneseDate } from "@/utils/date";

export default function HistoryPage() {
  const { userProfile } = useUserProfile();
  const { entries, isLoading, hasError } = useHistoryEntries();
  // entry が null なら新規登録、dialog が null なら閉じている
  const [dialog, setDialog] = useState<{ entry: HistoryEntry | null } | null>(null);
  const [viewer, setViewer] = useState<{ entryId: string; index: number } | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const canEdit = (entry: HistoryEntry) =>
    userProfile !== null && (userProfile.isAdmin || entry.userId === userProfile.uid);

  // 表示中に写真が減っても、残っている写真を表示する
  const viewerEntry = entries.find((entry) => entry.id === viewer?.entryId);
  const viewerIndex = Math.min(viewer?.index ?? 0, (viewerEntry?.photos.length ?? 0) - 1);

  const canDeletePhoto = (entry: HistoryEntry, photo: HistoryPhoto) =>
    canEdit(entry) || photo.userId === userProfile?.uid;

  const handleAddPhotos = async (entry: HistoryEntry, files: File[]) => {
    if (!userProfile) {
      throw new Error("ログイン情報を確認できません");
    }
    await addHistoryPhotos(userProfile.uid, entry, files);
  };

  const handleDeletePhoto = async (photo: HistoryPhoto) => {
    if (!window.confirm("この写真を削除しますか？")) {
      return;
    }
    setErrorMessage(null);
    try {
      await deleteHistoryPhoto(photo);
      if (viewerEntry?.photos.length === 1) {
        setViewer(null);
      }
    } catch (error) {
      setViewer(null);
      setErrorMessage(error instanceof Error ? error.message : "写真の削除に失敗しました");
    }
  };

  const handleSubmit = async (input: HistoryEntryInput) => {
    if (!userProfile) {
      throw new Error("ログイン情報を確認できません");
    }
    if (dialog?.entry) {
      await updateHistoryEntry(userProfile.uid, dialog.entry, input);
    } else {
      await createHistoryEntry(userProfile.uid, input);
    }
  };

  const handleDelete = async (entry: HistoryEntry) => {
    const target = entry.photos.length > 0 ? `記録と写真${entry.photos.length}枚` : "記録";
    if (!window.confirm(`${formatJapaneseDate(entry.date)}の${target}を削除しますか？`)) {
      return;
    }
    setErrorMessage(null);
    try {
      await deleteHistoryEntry(entry);
    } catch (error) {
      setErrorMessage(error instanceof Error ? error.message : "削除に失敗しました");
    }
  };

  return (
    <div className="mx-auto max-w-4xl space-y-8">
      <header className="flex items-center justify-between gap-4">
        <h1 className="text-2xl font-semibold text-slate-900">ヒストリー</h1>
        <button
          type="button"
          onClick={() => setDialog({ entry: null })}
          disabled={!userProfile}
          className="rounded-full bg-blue-600 px-5 py-2 text-sm font-semibold text-white shadow transition hover:bg-blue-700 disabled:cursor-not-allowed disabled:bg-blue-300"
        >
          新規登録
        </button>
      </header>

      {errorMessage && (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600">
          {errorMessage}
        </p>
      )}

      {isLoading ? (
        <p className="py-10 text-center text-sm text-slate-500">読み込み中...</p>
      ) : hasError ? (
        <p role="alert" className="rounded-xl bg-rose-50 px-4 py-3 text-sm text-rose-600">
          ヒストリーを取得できませんでした。時間をおいて読み込み直してください。
        </p>
      ) : entries.length === 0 ? (
        <p className="rounded-2xl border border-slate-200 bg-white p-10 text-center text-sm text-slate-500 shadow-sm">
          まだ記録がありません。最初の出来事を登録してみましょう。
        </p>
      ) : (
        <HistoryTimeline
          entries={entries}
          isAutoPlay={viewer === null && dialog === null}
          canEdit={canEdit}
          onEdit={(entry) => setDialog({ entry })}
          onDelete={handleDelete}
          onAddPhotos={handleAddPhotos}
          onOpenPhoto={(entry, index) => setViewer({ entryId: entry.id, index })}
        />
      )}

      {viewerEntry && viewerIndex >= 0 && (
        <HistoryPhotoViewer
          photos={viewerEntry.photos}
          index={viewerIndex}
          title={`${formatJapaneseDate(viewerEntry.date)}の写真`}
          canDelete={(photo) => canDeletePhoto(viewerEntry, photo)}
          onMove={(index) => setViewer({ entryId: viewerEntry.id, index })}
          onDelete={handleDeletePhoto}
          onClose={() => setViewer(null)}
        />
      )}

      {dialog && (
        <HistoryEntryDialog
          entry={dialog.entry}
          onSubmit={handleSubmit}
          onClose={() => setDialog(null)}
        />
      )}
    </div>
  );
}
