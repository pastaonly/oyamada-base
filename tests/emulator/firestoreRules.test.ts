import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { collection, doc, getDoc, getDocs, setDoc, updateDoc } from "firebase/firestore";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "vitest";
import { connectAs, createTestEnvironment, disconnectAll, seedMembers } from "./helpers";

describe("firestore.rules", () => {
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await createTestEnvironment();
  });
  beforeEach(async () => {
    await env.clearFirestore();
    await seedMembers(env);
  });
  afterEach(() => disconnectAll());
  afterAll(() => env.cleanup());

  it("会員だけが会員情報と予約を読める", async () => {
    await assertSucceeds(getDocs(collection(connectAs("alice").db, "users")));
    const { db } = connectAs("stranger");
    await assertFails(getDocs(collection(db, "users")));
    await assertFails(getDocs(collection(db, "reservations")));
  });

  it("未登録の人も自分の登録有無は確認できる", async () => {
    const { db } = connectAs("stranger");
    await assertSucceeds(getDoc(doc(db, "memberContracts", "stranger@example.com")));
    await assertFails(getDoc(doc(db, "memberContracts", "alice@example.com")));
  });

  it("自分に管理者権限を付けられない", async () => {
    await assertFails(updateDoc(doc(connectAs("alice").db, "users", "alice"), { isAdmin: true }));
  });

  it("他人の名義で予約できない", async () => {
    const { db } = connectAs("alice");
    await assertSucceeds(setDoc(doc(db, "reservations", "a"), { userId: "alice" }));
    await assertFails(setDoc(doc(db, "reservations", "b"), { userId: "bob" }));
  });

  it("活動の種類と事前登録を変更できるのは管理者だけ", async () => {
    const alice = connectAs("alice").db;
    const admin = connectAs("admin").db;
    await assertFails(setDoc(doc(alice, "activityDefinitions", "clean"), { title: "掃除" }));
    await assertFails(setDoc(doc(alice, "memberContracts", "new@example.com"), {}));
    await assertSucceeds(setDoc(doc(admin, "activityDefinitions", "clean"), { title: "掃除" }));
    await assertSucceeds(setDoc(doc(admin, "memberContracts", "new@example.com"), {}));
  });
});
