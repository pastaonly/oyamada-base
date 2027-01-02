export type HistoryPhoto = {
  id: string;
  // 写真を追加した人
  userId: string;
  url: string;
  // 一覧に出す小さい写真。この項目ができる前に追加された写真にはない
  thumbnailUrl?: string;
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
  // 同じ日付の中での並び順に使う（ミリ秒）
  createdAt: number;
  photos: HistoryPhoto[];
};

export type HistoryEntryInput = {
  date: string;
  comment: string;
  newPhotos: File[];
  removedPhotos: HistoryPhoto[];
};
