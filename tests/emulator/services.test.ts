import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import type { User } from "firebase/auth";
import { deleteDoc, doc, getDoc, setDoc, type Firestore } from "firebase/firestore";
import { getMetadata, listAll, ref, type FirebaseStorage } from "firebase/storage";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { buildUser } from "../fixtures";
import { connectAs, createTestEnvironment, disconnectAll, resetData, type TestUser } from "./helpers";

// アプリのコードが使う接続先を、エミュレーターにログインした人へ差し替える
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
  processActivityPhoto: async (file: File) => ({ main: { blob: file }, thumbnail: { blob: file } }),
  processAvatar: async () => new Blob(["small"]),
}));

const bob = buildUser({ uid: "bob", email: "bob@example.com", nickname: "ボブ" });

async function loginAs(uid: TestUser) {
  Object.assign(current, connectAs(uid));
  vi.resetModules();
  return {
    reservations: await import("@/services/reservations"),
    commons: await import("@/services/commons"),
    profile: await import("@/services/profile"),
  };
}

describe("データ操作", () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await createTestEnvironment();
  });
  beforeEach(async () => {
    await resetData(env);
  });
  afterEach(() => disconnectAll());
  afterAll(() => env.cleanup());

  const slot = { date: "2027-01-04", timeSlot: "morning" } as const;

  it("予約は押すたびに登録と取り消しが切り替わる", async () => {
    const { reservations } = await loginAs("alice");
    const target = { ...slot, space: "front", user: buildUser() } as const;
    expect(await reservations.toggleReservation(target)).toBe("created");
    expect(await reservations.toggleReservation(target)).toBe("removed");
  });

  it("リビングは1人だけ、手前の部屋は複数人で予約できる", async () => {
    const first = await loginAs("alice");
    await first.reservations.toggleReservation({ ...slot, space: "living", user: buildUser() });
    await first.reservations.toggleReservation({ ...slot, space: "front", user: buildUser() });
    const second = await loginAs("bob");
    expect(await second.reservations.toggleReservation({ ...slot, space: "living", user: bob })).toBe("blocked");
    expect(await second.reservations.toggleReservation({ ...slot, space: "front", user: bob })).toBe("created");
  });

  it("期間内の予約だけを購読し、コメントも届く", async () => {
    const { reservations } = await loginAs("alice");
    const user = buildUser();
    await reservations.toggleReservation({ ...slot, space: "front", user });
    await reservations.toggleReservation({ ...slot, date: "2027-02-01", space: "front", user });
    await reservations.setReservationComment({
      reservationId: reservations.reservationDocId(slot.date, "front", slot.timeSlot, user.uid),
      comment: "朝から使います",
    });
    const map = await new Promise<Record<string, { comment?: string }[]>>((resolve) => {
      const unsubscribe = reservations.subscribeReservationsByDateRange("2027-01-04", "2027-01-10", (value) => {
        resolve(value);
        setTimeout(() => unsubscribe());
      });
    });
    expect(Object.keys(map)).toEqual(["2027-01-04_front_morning"]);
    expect(map["2027-01-04_front_morning"][0].comment).toBe("朝から使います");
  });

  it("管理者が設定した優先部屋を本人が取得できる", async () => {
    await env.withSecurityRulesDisabled(async (context) => {
      await setDoc(doc(context.firestore(), "memberContracts", "alice@example.com"), { preferredRoom: "living" });
      await setDoc(doc(context.firestore(), "memberContracts", "bob@example.com"), { preferredRoom: "unknown" });
    });
    const { profile } = await loginAs("alice");
    expect(await profile.fetchPreferredRoom("alice@example.com")).toBe("living");
    expect(await profile.fetchPreferredRoom("bob@example.com")).toBeNull();
  });

  it("会員の初回ログインでプロフィールを作り、未登録の人は拒否する", async () => {
    await env.withSecurityRulesDisabled(async (context) => {
      await deleteDoc(doc(context.firestore(), "users", "alice"));
    });
    const member = await loginAs("alice");
    await member.profile.ensureUserProfile({
      uid: "alice",
      email: "alice@example.com",
      displayName: "Alice",
      photoURL: null,
    } as User);
    const created = await getDoc(doc(current.db, "users", "alice"));
    expect(created.data()).toMatchObject({ nickname: "Alice", isAdmin: false });

    const outsider = await loginAs("stranger");
    await expect(
      outsider.profile.ensureUserProfile({ uid: "stranger", email: "stranger@example.com" } as User),
    ).rejects.toThrow("このメールアドレスは登録されていません");
  });

  it("活動を記録し、ありがとうとコメントの件数が増減する", async () => {
    const admin = await loginAs("admin");
    const definitionId = await admin.commons.createActivityDefinition({
      title: "掃除",
      iconId: "sparkles",
      options: [{ id: "floor", label: "床" }],
      isActive: true,
    });

    const alice = await loginAs("alice");
    const logId = await alice.commons.createActivityLog({
      input: {
        definitionId,
        optionIds: ["floor"],
        note: "きれいにしました",
        executedAt: new Date("2027-01-01T10:00:00+09:00"),
        photoFile: null,
      },
      user: buildUser(),
    });

    const second = await loginAs("bob");
    await second.commons.incrementActivityThanks(logId);
    await second.commons.createActivityComment({ logId, input: { body: "ありがとう" }, user: bob });
    const { logs } = await second.commons.fetchActivityLogs({ limitCount: 10 });
    expect(logs).toHaveLength(1);
    expect(logs[0]).toMatchObject({ optionLabels: ["床"], thanksCount: 1, commentCount: 1 });

    const commentId = await new Promise<string>((resolve) => {
      const unsubscribe = second.commons.listenActivityComments(logId, (comments) => {
        if (comments.length > 0) {
          resolve(comments[0].id);
          setTimeout(() => unsubscribe());
        }
      });
    });
    await second.commons.deleteActivityComment({ logId, commentId, user: bob });
    const after = await second.commons.fetchActivityLogs({ limitCount: 10, userId: "alice" });
    expect(after.logs[0].commentCount).toBe(0);
  });

  it("活動の写真を差し替えると、新しい写真が別の場所に残り、古い写真は消える", async () => {
    const admin = await loginAs("admin");
    const definitionId = await admin.commons.createActivityDefinition({
      title: "掃除",
      iconId: "sparkles",
      options: [],
      isActive: true,
    });
    const { commons } = await loginAs("alice");
    const input = { definitionId, optionIds: [], note: "", executedAt: new Date() };
    const user = buildUser();
    const photoFile = new File(["1"], "1.jpg", { type: "image/jpeg" });
    const logId = await commons.createActivityLog({ input: { ...input, photoFile }, user });
    const before = (await commons.fetchActivityLogs({ limitCount: 1 })).logs[0].photo!;
    await commons.updateActivityLog({ logId, input: { ...input, photoFile, removePhoto: false }, user });
    const after = (await commons.fetchActivityLogs({ limitCount: 1 })).logs[0].photo!;

    const root = await listAll(ref(current.storage, `activityLogs/alice/${logId}`));
    const folders = await Promise.all(root.prefixes.map((folder) => listAll(folder)));
    const items = [root, ...folders].flatMap((list) => list.items);
    expect(items.map((item) => item.fullPath).sort()).toEqual(
      [after.storagePath, after.thumbnailStoragePath].sort(),
    );
    for (const item of items) {
      expect((await getMetadata(item)).cacheControl).toContain("max-age=31536000");
    }
    expect(after.storagePath).not.toBe(before.storagePath);
  });

  it("プロフィール画像を縮小し、端末に長く残せる設定で保存する", async () => {
    const { profile } = await loginAs("alice");
    const url = await profile.updateUserAvatar(new File(["1"], "1.png", { type: "image/png" }), buildUser());
    expect((await getDoc(doc(current.db, "users", "alice"))).data()?.photoURL).toBe(url);
    expect(await getMetadata(ref(current.storage, url))).toMatchObject({
      size: "small".length,
      contentType: "image/jpeg",
      cacheControl: expect.stringContaining("max-age=31536000"),
    });
  });
});
