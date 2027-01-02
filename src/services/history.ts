import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
  startAfter,
  where,
  writeBatch,
  type DocumentSnapshot,
  type QueryDocumentSnapshot,
  type Timestamp,
  type WriteBatch,
} from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { db, storage } from "@/lib/firebaseConfig";
import type { HistoryEntry, HistoryEntryInput, HistoryPhoto } from "@/types/history";
import { processActivityPhoto } from "@/utils/image";

const ENTRIES = "historyEntries";
// 登録した人以外も写真を追加できるよう、記録とは別のコレクションに1枚ずつ保存する
const PHOTOS = "historyPhotos";

// 写真の記録をまとめて探せる件数（30件）に収める
const PAGE_SIZE = 10;
// カードの幅に合わせた大きさ。原寸は写真を開いたときだけ読み込む
const THUMBNAIL_WIDTH = 480;
// 写真は上書きしないため、一度読み込んだものは端末に残して使い回す
const PHOTO_METADATA = {
  contentType: "image/jpeg",
  cacheControl: "private, max-age=31536000, immutable",
};

type EntryDoc = Omit<HistoryEntry, "id" | "photos" | "createdAt"> & { createdAt: Timestamp };
type PhotoDoc = Omit<HistoryPhoto, "id"> & {
  entryId: string;
  // 一度に追加した写真の中での順番
  order: number;
  createdAt: Timestamp;
};
type UploadedPhoto = Omit<HistoryPhoto, "id" | "userId">;

export type HistoryCursor = QueryDocumentSnapshot;
export type HistoryPage = {
  entries: HistoryEntry[];
  // 続きを読み込む位置。最後まで読んだら null
  nextCursor: HistoryCursor | null;
};

// 写真は追加した順に並べる
async function withPhotos(entryDocs: DocumentSnapshot[]): Promise<HistoryEntry[]> {
  if (entryDocs.length === 0) {
    return [];
  }
  const snapshot = await getDocs(
    query(collection(db, PHOTOS), where("entryId", "in", entryDocs.map((entry) => entry.id))),
  );
  const rows = snapshot.docs
    .map((docSnap) => ({ id: docSnap.id, data: docSnap.data() as PhotoDoc }))
    .sort(
      (a, b) =>
        a.data.createdAt.toMillis() - b.data.createdAt.toMillis() || a.data.order - b.data.order,
    );
  return entryDocs.map((docSnap) => {
    const { date, comment, userId, createdAt } = docSnap.data() as EntryDoc;
    return {
      id: docSnap.id,
      date,
      comment,
      userId,
      createdAt: createdAt.toMillis(),
      photos: rows
        .filter(({ data }) => data.entryId === docSnap.id)
        .map(({ id, data }) => ({
          id,
          userId: data.userId,
          url: data.url,
          thumbnailUrl: data.thumbnailUrl,
          storagePath: data.storagePath,
          width: data.width,
          height: data.height,
        })),
    };
  });
}

// 新しい日付から順に、1ページ分だけ読み込む。同じ日付の中の順番は、受け取った側で createdAt を使ってそろえる
export async function fetchHistoryPage(cursor: HistoryCursor | null): Promise<HistoryPage> {
  const { docs } = await getDocs(
    query(
      collection(db, ENTRIES),
      orderBy("date", "desc"),
      ...(cursor ? [startAfter(cursor)] : []),
      limit(PAGE_SIZE),
    ),
  );
  return {
    entries: await withPhotos(docs),
    nextCursor: docs.length === PAGE_SIZE ? docs[docs.length - 1] : null,
  };
}

// 削除されていれば null を返す
export async function fetchHistoryEntry(entryId: string): Promise<HistoryEntry | null> {
  const docSnap = await getDoc(doc(db, ENTRIES, entryId));
  return docSnap.exists() ? (await withPhotos([docSnap]))[0] : null;
}

function thumbnailPath(storagePath: string) {
  return storagePath.replace(/\.jpg$/, "_thumb.jpg");
}

async function deletePhotoFiles(photos: Pick<HistoryPhoto, "storagePath" | "thumbnailUrl">[]) {
  // 記録の保存や削除は済んでいるため、写真を消せなくても失敗にしない
  await Promise.all(
    photos
      .flatMap(({ storagePath, thumbnailUrl }) =>
        thumbnailUrl === undefined ? [storagePath] : [storagePath, thumbnailPath(storagePath)],
      )
      .map((path) =>
        deleteObject(ref(storage, path)).catch((error) => {
          console.error("Failed to delete history photo", error);
        }),
      ),
  );
}

// 写真を保存してから、記録をまとめて書き込む。prepare には写真と同時に書き込む内容を渡す。途中で失敗したら、保存した写真を消す
async function saveWithPhotos(
  userId: string,
  entry: { id: string; userId: string },
  files: File[],
  prepare: (batch: WriteBatch) => void = () => {},
) {
  const uploaded: UploadedPhoto[] = [];
  try {
    for (const file of files) {
      const { main, thumbnail } = await processActivityPhoto(file, {
        thumbnailWidth: THUMBNAIL_WIDTH,
      });
      // 記録を登録した人も消せるよう、パスに両者の uid を入れる（storage.rules で使う）
      const storagePath = `${ENTRIES}/${entry.userId}/${userId}/${entry.id}/${crypto.randomUUID()}.jpg`;
      const photo: UploadedPhoto = { url: "", storagePath, width: main.width, height: main.height };
      const photoRef = ref(storage, storagePath);
      await uploadBytes(photoRef, main.blob, PHOTO_METADATA);
      uploaded.push(photo);
      photo.url = await getDownloadURL(photoRef);
      const thumbnailRef = ref(storage, thumbnailPath(storagePath));
      await uploadBytes(thumbnailRef, thumbnail.blob, PHOTO_METADATA);
      photo.thumbnailUrl = "";
      photo.thumbnailUrl = await getDownloadURL(thumbnailRef);
    }
    const batch = writeBatch(db);
    prepare(batch);
    uploaded.forEach((photo, order) => {
      batch.set(doc(collection(db, PHOTOS)), {
        ...photo,
        entryId: entry.id,
        userId,
        order,
        createdAt: serverTimestamp(),
      });
    });
    await batch.commit();
  } catch (error) {
    await deletePhotoFiles(uploaded);
    throw error;
  }
}

// 登録した記録のIDを返す
export async function createHistoryEntry(
  userId: string,
  input: HistoryEntryInput,
): Promise<string> {
  const entryRef = doc(collection(db, ENTRIES));
  await saveWithPhotos(userId, { id: entryRef.id, userId }, input.newPhotos, (batch) => {
    batch.set(entryRef, {
      date: input.date,
      comment: input.comment,
      userId,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  });
  return entryRef.id;
}

export async function updateHistoryEntry(
  userId: string,
  entry: HistoryEntry,
  input: HistoryEntryInput,
) {
  await saveWithPhotos(userId, entry, input.newPhotos, (batch) => {
    batch.update(doc(db, ENTRIES, entry.id), {
      date: input.date,
      comment: input.comment,
      updatedAt: serverTimestamp(),
    });
    input.removedPhotos.forEach((photo) => batch.delete(doc(db, PHOTOS, photo.id)));
  });
  await deletePhotoFiles(input.removedPhotos);
}

// 登録した人以外も使える
export async function addHistoryPhotos(userId: string, entry: HistoryEntry, files: File[]) {
  await saveWithPhotos(userId, entry, files);
}

export async function deleteHistoryPhoto(photo: HistoryPhoto) {
  const batch = writeBatch(db);
  batch.delete(doc(db, PHOTOS, photo.id));
  await batch.commit();
  await deletePhotoFiles([photo]);
}

export async function deleteHistoryEntry(entry: HistoryEntry) {
  // 画面を開いたあとに他の人が追加した写真も消す
  const snapshot = await getDocs(query(collection(db, PHOTOS), where("entryId", "==", entry.id)));
  const batch = writeBatch(db);
  batch.delete(doc(db, ENTRIES, entry.id));
  snapshot.docs.forEach((docSnap) => batch.delete(docSnap.ref));
  await batch.commit();
  await deletePhotoFiles(snapshot.docs.map((docSnap) => docSnap.data() as PhotoDoc));
}
