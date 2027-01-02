import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import {
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  setDoc,
  updateDoc,
  type Firestore,
} from "firebase/firestore";
import {
  deleteObject,
  getBytes,
  getMetadata,
  ref,
  uploadBytes,
  type FirebaseStorage,
} from "firebase/storage";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryEntry, HistoryEntryInput, HistoryPhoto } from "@/types/history";
import { connectAs, createTestEnvironment, disconnectAll, resetData, type TestUser } from "./helpers";

const current = vi.hoisted(() => ({
  db: undefined as unknown as Firestore,
  storage: undefined as unknown as FirebaseStorage,
}));
vi.mock("@/lib/firebaseConfig", () => ({
  get db() {
    return current.db;
  },
  get storage() {
    return current.storage;
  },
}));
// 画像の縮小はブラウザでしか動かないため差し替える
vi.mock("@/utils/image", () => ({
  processActivityPhoto: async (file: File) => ({
    main: { blob: file, width: Number(file.name), height: 600 },
    thumbnail: { blob: file, width: 480, height: 360 },
  }),
}));

import {
  addHistoryPhotos,
  createHistoryEntry,
  deleteHistoryEntry,
  deleteHistoryPhoto,
  fetchHistoryEntry,
  fetchHistoryPage,
  updateHistoryEntry,
} from "@/services/history";

function input(overrides: Partial<HistoryEntryInput> = {}): HistoryEntryInput {
  return { date: "2027-01-01", comment: "オープン", newPhotos: [], removedPhotos: [], ...overrides };
}

// 順番を確かめられるよう、幅で見分ける
function photo(width: number) {
  return new File([new Uint8Array([1, 2, 3])], String(width), { type: "image/jpeg" });
}

function loginAs(uid: TestUser) {
  Object.assign(current, connectAs(uid));
}

async function loadEntries(): Promise<HistoryEntry[]> {
  return (await fetchHistoryPage(null)).entries;
}

// 原寸とサムネイルのうち、残っている数
async function countFiles({ storagePath }: HistoryPhoto) {
  const { storage } = connectAs("alice");
  const results = await Promise.allSettled(
    [storagePath, storagePath.replace(".jpg", "_thumb.jpg")].map((path) => getBytes(ref(storage, path))),
  );
  return results.filter((result) => result.status === "fulfilled").length;
}

describe("ヒストリー", () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await createTestEnvironment();
  });
  beforeEach(async () => {
    await resetData(env);
    loginAs("alice");
  });
  afterEach(() => disconnectAll());
  afterAll(() => env.cleanup());

  it("新しい日付から10件ずつ、重複も抜けもなく読み込む", async () => {
    // 同じ日付がページの境目をまたぐ並びも含める
    const dates = Array.from({ length: 20 }, (_, i) => `2026-01-${String(20 - Math.floor(i / 3)).padStart(2, "0")}`);
    for (const date of [...dates].reverse()) {
      await createHistoryEntry("alice", input({ date }));
    }
    const first = await fetchHistoryPage(null);
    const second = await fetchHistoryPage(first.nextCursor);
    const third = await fetchHistoryPage(second.nextCursor);
    expect([first, second, third].map((page) => page.entries.length)).toEqual([10, 10, 0]);
    expect(third.nextCursor).toBeNull();
    const all = [...first.entries, ...second.entries];
    expect(all.map((entry) => entry.date)).toEqual(dates);
    expect(new Set(all.map((entry) => entry.id)).size).toBe(20);
  });

  it("1件だけ読み直せて、削除済みなら null になる", async () => {
    const id = await createHistoryEntry("alice", input({ newPhotos: [photo(1)] }));
    const entry = await fetchHistoryEntry(id);
    expect(entry).toMatchObject({ id, comment: "オープン", createdAt: expect.any(Number) });
    expect(entry?.photos).toHaveLength(1);
    await deleteHistoryEntry(entry!);
    expect(await fetchHistoryEntry(id)).toBeNull();
  });

  it("写真ごとにサムネイルを保存し、端末に長く残せるようにする", async () => {
    await createHistoryEntry("alice", input({ newPhotos: [photo(1)] }));
    const [{ photos }] = await loadEntries();
    expect(photos[0].thumbnailUrl).toContain("_thumb.jpg");
    expect(photos[0].thumbnailUrl).not.toBe(photos[0].url);
    expect(await countFiles(photos[0])).toBe(2);
    const metadata = await getMetadata(ref(current.storage, photos[0].storagePath));
    expect(metadata.cacheControl).toContain("max-age=31536000");
  });

  it("サムネイルのない以前の写真も、読み込みと削除ができる", async () => {
    const id = await createHistoryEntry("alice", input());
    const storagePath = `historyEntries/alice/alice/${id}/old.jpg`;
    await uploadBytes(ref(current.storage, storagePath), photo(1), { contentType: "image/jpeg" });
    await setDoc(doc(collection(current.db, "historyPhotos")), {
      entryId: id, userId: "alice", url: "https://example.com/old.jpg", storagePath,
      width: 1, height: 1, order: 0, createdAt: serverTimestamp(),
    });
    const [{ photos }] = await loadEntries();
    expect(photos[0].thumbnailUrl).toBeUndefined();
    const logged = vi.spyOn(console, "error").mockImplementation(() => {});
    await deleteHistoryPhoto(photos[0]);
    expect(logged).not.toHaveBeenCalled();
    logged.mockRestore();
    expect(await countFiles(photos[0])).toBe(0);
  });

  it("複数の写真を選んだ順に登録し、編集で追加と取り外しができる", async () => {
    await createHistoryEntry("alice", input({ newPhotos: [photo(1), photo(2)] }));
    const [created] = await loadEntries();
    expect(created.photos.map((item) => item.width)).toEqual([1, 2]);

    const [first, second] = created.photos;
    await updateHistoryEntry(
      "alice",
      created,
      input({ comment: "変更", newPhotos: [photo(3)], removedPhotos: [first] }),
    );
    const [updated] = await loadEntries();
    expect(updated.comment).toBe("変更");
    expect(updated.photos.map((item) => item.width)).toEqual([2, 3]);
    expect(await countFiles(first)).toBe(0);
    expect(await countFiles(second)).toBe(2);
  });

  it("他の会員の記録にも写真を追加でき、自分が追加した写真だけを消せる", async () => {
    await createHistoryEntry("alice", input({ newPhotos: [photo(1)] }));
    loginAs("bob");
    await addHistoryPhotos("bob", (await loadEntries())[0], [photo(2), photo(3)]);
    loginAs("bob");
    const [entry] = await loadEntries();
    expect(entry.photos.map((item) => [item.width, item.userId])).toEqual([
      [1, "alice"],
      [2, "bob"],
      [3, "bob"],
    ]);
    await assertFails(deleteHistoryPhoto(entry.photos[0]));
    await assertFails(deleteObject(ref(current.storage, entry.photos[0].storagePath)));
    await deleteHistoryPhoto(entry.photos[1]);
    expect(await countFiles(entry.photos[1])).toBe(0);

    // 記録を登録した人は、他の人が追加した写真も消せる
    loginAs("alice");
    await deleteHistoryPhoto(entry.photos[2]);
    expect(await countFiles(entry.photos[2])).toBe(0);
    expect((await loadEntries())[0].photos.map((item) => item.width)).toEqual([1]);
  });

  it.each(["alice", "admin"] as const)(
    "%s が記録を削除すると、あとから追加された写真も消える",
    async (uid) => {
      await createHistoryEntry("alice", input({ newPhotos: [photo(1)] }));
      const [beforeAdd] = await loadEntries();
      loginAs("bob");
      await addHistoryPhotos("bob", beforeAdd, Array.from({ length: 10 }, (_, i) => photo(i + 2)));

      // 接続し直して、手元に残ったデータではなくサーバーの内容を読む
      loginAs(uid);
      const [{ photos }] = await loadEntries();
      expect(photos).toHaveLength(11);
      await deleteHistoryEntry(beforeAdd);
      expect(await loadEntries()).toEqual([]);
      expect((await getDocs(collection(current.db, "historyPhotos"))).size).toBe(0);
      const remaining = await Promise.all(photos.map(countFiles));
      expect(remaining).toEqual(photos.map(() => 0));
    },
  );

  it("管理者は他の会員の記録を編集できる", async () => {
    await createHistoryEntry("alice", input({ newPhotos: [photo(1)] }));
    const [entry] = await loadEntries();
    loginAs("admin");
    await updateHistoryEntry(
      "admin",
      entry,
      input({ comment: "管理者が修正", newPhotos: [photo(2)], removedPhotos: entry.photos }),
    );
    const [updated] = await loadEntries();
    expect(updated).toMatchObject({ comment: "管理者が修正", userId: "alice" });
    expect(updated.photos.map((item) => item.userId)).toEqual(["admin"]);
  });

  it("写真の登録で、他人の名義・存在しない記録・他の写真の場所は使えない", async () => {
    await createHistoryEntry("alice", input());
    const [{ id }] = await loadEntries();
    const valid = {
      entryId: id,
      userId: "bob",
      url: "https://example.com/a.jpg",
      storagePath: `historyEntries/alice/bob/${id}/a.jpg`,
      width: 1,
      height: 1,
      order: 0,
      createdAt: serverTimestamp(),
    };
    const save = (data: object, uid: TestUser = "bob") =>
      setDoc(doc(collection(connectAs(uid).db, "historyPhotos")), data);
    await assertSucceeds(save(valid));
    await assertSucceeds(save({ ...valid, thumbnailUrl: "https://example.com/a_thumb.jpg" }));
    await assertFails(save({ ...valid, thumbnailUrl: 1 }));
    await assertFails(save({ ...valid, userId: "alice" }));
    await assertFails(save({ ...valid, storagePath: `historyEntries/alice/alice/${id}/a.jpg` }));
    await assertFails(save({ ...valid, entryId: "none", storagePath: "historyEntries/alice/bob/none/a.jpg" }));
    await assertFails(
      save({ ...valid, userId: "stranger", storagePath: `historyEntries/alice/stranger/${id}/a.jpg` }, "stranger"),
    );
    await assertFails(getDocs(collection(connectAs("stranger").db, "historyPhotos")));
  });

  it("会員以外は読めず、他の会員の記録は変更できない", async () => {
    await createHistoryEntry("alice", input());
    const [entry] = await loadEntries();
    await assertFails(getDocs(collection(connectAs("stranger").db, "historyEntries")));
    const target = doc(connectAs("bob").db, "historyEntries", entry.id);
    await assertFails(updateDoc(target, { comment: "書き換え" }));
    await assertFails(deleteDoc(target));
  });

  it("他人の名義や、形式の違う内容では登録できない", async () => {
    const valid = { date: "2027-01-01", comment: "a", userId: "alice", createdAt: serverTimestamp() };
    const save = (data: object) => setDoc(doc(collection(current.db, "historyEntries")), data);
    await assertSucceeds(save(valid));
    await assertFails(save({ ...valid, userId: "bob" }));
    await assertFails(save({ ...valid, date: "2027/1/1" }));
    await assertFails(save({ ...valid, comment: "" }));
    await assertFails(save({ ...valid, comment: "あ".repeat(2001) }));
    await assertFails(save({ ...valid, createdAt: "今日" }));
  });
});
