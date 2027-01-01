import { readFileSync } from "node:fs";
import { initializeTestEnvironment, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteApp, initializeApp, type FirebaseApp } from "firebase/app";
import { connectFirestoreEmulator, doc, getFirestore, setDoc, type Firestore } from "firebase/firestore";
import { connectStorageEmulator, getStorage, type FirebaseStorage } from "firebase/storage";

// 実在しないプロジェクト。demo- で始まるIDはエミュレーター専用で、本番には接続しない
const PROJECT_ID = "demo-oyamadai";
const BUCKET = `${PROJECT_ID}.appspot.com`;
const HOST = "127.0.0.1";
const FIRESTORE_PORT = 18080;
const STORAGE_PORT = 19199;

export type TestUser = "alice" | "bob" | "admin" | "stranger";

export async function createTestEnvironment() {
  return initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: { host: HOST, port: FIRESTORE_PORT, rules: readFileSync("firestore.rules", "utf8") },
    storage: { host: HOST, port: STORAGE_PORT, rules: readFileSync("storage.rules", "utf8") },
  });
}

// データを空にして会員を登録し直す。閉じた直後の接続が残っているとエミュレーターが
// 消去に失敗することがあるため、その場合はやり直す
export async function resetData(env: RulesTestEnvironment) {
  for (let attempt = 1; ; attempt += 1) {
    try {
      await env.clearFirestore();
      break;
    } catch (error) {
      if (attempt === 5) {
        throw error;
      }
      await new Promise((resolve) => setTimeout(resolve, 100));
    }
  }
  await env.clearStorage();
  await seedMembers(env);
}

// alice・bob は会員、admin は管理者、stranger は事前登録のない人
async function seedMembers(env: RulesTestEnvironment) {
  await env.withSecurityRulesDisabled(async (context) => {
    const db = context.firestore();
    for (const uid of ["alice", "bob", "admin"]) {
      const email = `${uid}@example.com`;
      await setDoc(doc(db, "memberContracts", email), { email });
      await setDoc(doc(db, "users", uid), { uid, email, nickname: uid, isAdmin: uid === "admin" });
    }
  });
}

const apps: FirebaseApp[] = [];

// アプリと同じ Firebase SDK で、指定した人としてログインした状態を作る
export function connectAs(uid: TestUser): { db: Firestore; storage: FirebaseStorage } {
  const app = initializeApp(
    { projectId: PROJECT_ID, storageBucket: BUCKET, apiKey: "test" },
    `${uid}-${apps.length}`,
  );
  apps.push(app);
  const mockUserToken = { user_id: uid, email: `${uid}@example.com`, email_verified: true };
  const db = getFirestore(app);
  connectFirestoreEmulator(db, HOST, FIRESTORE_PORT, { mockUserToken });
  const storage = getStorage(app);
  connectStorageEmulator(storage, HOST, STORAGE_PORT, { mockUserToken });
  return { db, storage };
}

export async function disconnectAll() {
  await Promise.all(apps.splice(0).map((app) => deleteApp(app)));
}
