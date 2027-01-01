import {
  Timestamp,
  collection,
  doc,
  getDocs,
  limit,
  onSnapshot,
  orderBy,
  query,
  serverTimestamp,
  updateDoc,
  where,
  type Unsubscribe,
} from "firebase/firestore";
import { db } from "@/lib/firebaseConfig";

// 長く見ていない会員でも読み取りが増えすぎないよう、新着を数える投稿の上限を決める
const MAX_UNREAD_LOGS = 20;

// 他の会員が投稿した未読のアクティビティ数を購読する。
// 既読の位置は users/{uid}.commonsLastSeenAt に、見た中で最も新しい投稿の createdAt を保存する
export function subscribeUnreadActivityCount(
  userId: string,
  callback: (count: number) => void,
): Unsubscribe {
  const userRef = doc(db, "users", userId);
  let lastSeenAt: Timestamp | null = null;
  let isBaselineRequested = false;
  let unsubscribeLogs: Unsubscribe | null = null;

  const handleError = (error: unknown) => {
    console.error("Failed to subscribe unread activities", error);
    callback(0);
  };

  const unsubscribeUser = onSnapshot(
    userRef,
    // サーバーと同期したことを知るため、メタデータの変化も受け取る
    { includeMetadataChanges: true },
    (snapshot) => {
      if (!snapshot.exists()) {
        return;
      }

      const next: unknown = snapshot.data({ serverTimestamps: "estimate" }).commonsLastSeenAt;
      if (!(next instanceof Timestamp)) {
        // 初めて使う会員は、今より前の投稿を新着に数えない。古いキャッシュでは判断しない
        if (!snapshot.metadata.fromCache && !isBaselineRequested) {
          isBaselineRequested = true;
          updateDoc(userRef, { commonsLastSeenAt: serverTimestamp() }).catch(handleError);
        }
        return;
      }

      if (lastSeenAt?.isEqual(next)) {
        return;
      }
      lastSeenAt = next;
      unsubscribeLogs?.();
      unsubscribeLogs = onSnapshot(
        query(
          collection(db, "activityLogs"),
          where("createdAt", ">", next),
          orderBy("createdAt", "desc"),
          limit(MAX_UNREAD_LOGS),
        ),
        (logs) => callback(logs.docs.filter((log) => log.data().userId !== userId).length),
        handleError,
      );
    },
    handleError,
  );

  return () => {
    unsubscribeUser();
    unsubscribeLogs?.();
  };
}

export async function fetchLatestActivityCreatedAt(): Promise<Timestamp | null> {
  const snapshot = await getDocs(
    query(collection(db, "activityLogs"), orderBy("createdAt", "desc"), limit(1)),
  );
  const createdAt: unknown = snapshot.docs[0]?.data().createdAt;
  return createdAt instanceof Timestamp ? createdAt : null;
}

export async function markActivitiesSeen(userId: string, seenAt: Timestamp) {
  await updateDoc(doc(db, "users", userId), { commonsLastSeenAt: seenAt });
}
