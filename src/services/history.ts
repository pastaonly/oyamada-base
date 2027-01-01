import {
  collection,
  doc,
  getDocs,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  where,
  writeBatch,
  type Timestamp,
  type Unsubscribe,
  type WriteBatch,
} from "firebase/firestore";
import { deleteObject, getDownloadURL, ref, uploadBytes } from "firebase/storage";
import { db, storage } from "@/lib/firebaseConfig";
import type { HistoryEntry, HistoryEntryInput, HistoryPhoto } from "@/types/history";
import { processActivityPhoto } from "@/utils/image";

const ENTRIES = "historyEntries";
// 登録した人以外も写真を追加できるよう、記録とは別のコレクションに1枚ずつ保存する
const PHOTOS = "historyPhotos";

type EntryDoc = Omit<HistoryEntry, "id" | "photos"> & { createdAt: Timestamp };
type PhotoDoc = Omit<HistoryPhoto, "id"> & {
  entryId: string;
  // 一度に追加した写真の中での順番
  order: number;
  createdAt: Timestamp;
};
type UploadedPhoto = Omit<HistoryPhoto, "id" | "userId">;

// 新しい日付を先頭にし、同じ日付なら後から登録したものを先にする。写真は追加した順に並べる
export function subscribeHistoryEntries(
  callback: (entries: HistoryEntry[]) => void,
  onError: (error: unknown) => void,
): Unsubscribe {
  let entries: Omit<HistoryEntry, "photos">[] | null = null;
  let photosByEntry: Map<string, HistoryPhoto[]> | null = null;

  const notify = () => {
    if (entries && photosByEntry) {
      const photos = photosByEntry;
      callback(entries.map((entry) => ({ ...entry, photos: photos.get(entry.id) ?? [] })));
    }
  };

  const unsubscribeEntries = onSnapshot(
    query(collection(db, ENTRIES), orderBy("date", "desc")),
    (snapshot) => {
      entries = snapshot.docs
        .map((docSnap) => ({
          id: docSnap.id,
          data: docSnap.data({ serverTimestamps: "estimate" }) as EntryDoc,
        }))
        .sort(
          (a, b) =>
            b.data.date.localeCompare(a.data.date) ||
            b.data.createdAt.toMillis() - a.data.createdAt.toMillis(),
        )
        .map(({ id, data }) => ({
          id,
          date: data.date,
          comment: data.comment,
          userId: data.userId,
        }));
      notify();
    },
    onError,
  );

  const unsubscribePhotos = onSnapshot(
    collection(db, PHOTOS),
    (snapshot) => {
      const rows = snapshot.docs
        .map((docSnap) => ({
          id: docSnap.id,
          data: docSnap.data({ serverTimestamps: "estimate" }) as PhotoDoc,
        }))
        .sort(
          (a, b) =>
            a.data.createdAt.toMillis() - b.data.createdAt.toMillis() ||
            a.data.order - b.data.order,
        );
      const grouped = new Map<string, HistoryPhoto[]>();
      for (const { id, data } of rows) {
        const { entryId, userId, url, storagePath, width, height } = data;
        const photos = grouped.get(entryId) ?? [];
        photos.push({ id, userId, url, storagePath, width, height });
        grouped.set(entryId, photos);
      }
      photosByEntry = grouped;
      notify();
    },
    onError,
  );

  return () => {
    unsubscribeEntries();
    unsubscribePhotos();
  };
}

async function deletePhotoFiles(photos: { storagePath: string }[]) {
  // 記録の保存や削除は済んでいるため、写真を消せなくても失敗にしない
  await Promise.all(
    photos.map((photo) =>
      deleteObject(ref(storage, photo.storagePath)).catch((error) => {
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
      const { main } = await processActivityPhoto(file);
      // 記録を登録した人も消せるよう、パスに両者の uid を入れる（storage.rules で使う）
      const storagePath = `${ENTRIES}/${entry.userId}/${userId}/${entry.id}/${crypto.randomUUID()}.jpg`;
      const photoRef = ref(storage, storagePath);
      await uploadBytes(photoRef, main.blob, { contentType: "image/jpeg" });
      const photo = { url: "", storagePath, width: main.width, height: main.height };
      uploaded.push(photo);
      photo.url = await getDownloadURL(photoRef);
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

export async function createHistoryEntry(userId: string, input: HistoryEntryInput) {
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
