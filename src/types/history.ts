export type HistoryPhoto = {
  id: string;
  // 写真を追加した人
  userId: string;
  url: string;
  storagePath: string;
  width: number;
  height: number;
};

export type HistoryEntry = {
  id: string;
  // YYYY-MM-DD
  date: string;
  comment: string;
  // 最初に登録した人
  userId: string;
  photos: HistoryPhoto[];
};

export type HistoryEntryInput = {
  date: string;
  comment: string;
  newPhotos: File[];
  removedPhotos: HistoryPhoto[];
};
