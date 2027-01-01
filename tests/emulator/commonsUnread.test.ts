import type { RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { addDoc, collection, doc, getDoc, serverTimestamp, type Firestore } from "firebase/firestore";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { connectAs, createTestEnvironment, disconnectAll, seedMembers } from "./helpers";

const current = vi.hoisted(() => ({ db: undefined as unknown as Firestore }));
vi.mock("@/lib/firebaseConfig", () => ({
  get db() {
    return current.db;
  },
}));

import {
  fetchLatestActivityCreatedAt,
  markActivitiesSeen,
  subscribeUnreadActivityCount,
} from "@/services/commonsUnread";

async function postAs(uid: "alice" | "bob") {
  await addDoc(collection(connectAs(uid).db, "activityLogs"), {
    userId: uid,
    createdAt: serverTimestamp(),
  });
}

describe("コモンズの新着", () => {
  let env: RulesTestEnvironment;
  let unsubscribe = () => {};
  beforeAll(async () => {
    env = await createTestEnvironment();
  });
  beforeEach(async () => {
    await env.clearFirestore();
    await seedMembers(env);
    current.db = connectAs("alice").db;
  });
  afterEach(async () => {
    unsubscribe();
    await disconnectAll();
  });
  afterAll(() => env.cleanup());

  async function subscribe() {
    const counts: number[] = [];
    unsubscribe = subscribeUnreadActivityCount("alice", (count) => counts.push(count));
    await vi.waitFor(() => expect(counts.at(-1)).toBe(0), { timeout: 5000 });
    // 初回の基準時刻がサーバーに保存されるまで待つ
    await vi.waitFor(async () => {
      const snapshot = await getDoc(doc(connectAs("alice").db, "users", "alice"));
      expect(snapshot.data()?.commonsLastSeenAt).toBeDefined();
    }, { timeout: 5000 });
    return counts;
  }

  it("使い始める前の投稿は数えず、その後の他の会員の投稿だけを数える", async () => {
    await postAs("bob");
    const counts = await subscribe();
    await postAs("alice");
    await postAs("bob");
    await postAs("bob");
    await vi.waitFor(() => expect(counts.at(-1)).toBe(2), { timeout: 5000 });
    expect(Math.max(...counts)).toBe(2);
  });

  it("既読にすると0件に戻り、次の投稿からまた数える", async () => {
    const counts = await subscribe();
    await postAs("bob");
    await vi.waitFor(() => expect(counts.at(-1)).toBe(1), { timeout: 5000 });
    const latest = await fetchLatestActivityCreatedAt();
    await markActivitiesSeen("alice", latest!);
    await vi.waitFor(() => expect(counts.at(-1)).toBe(0), { timeout: 5000 });
    await postAs("bob");
    await vi.waitFor(() => expect(counts.at(-1)).toBe(1), { timeout: 5000 });
  });

  it("投稿が1件もなければ既読の位置はない", async () => {
    expect(await fetchLatestActivityCreatedAt()).toBeNull();
  });
});
