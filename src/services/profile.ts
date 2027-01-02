import { ref, uploadBytes, getDownloadURL } from "firebase/storage";
import {
  collection,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  where,
  writeBatch,
} from "firebase/firestore";
import type { User } from "firebase/auth";
import { storage, db } from "@/lib/firebaseConfig";
import { SPACES, type SpaceKey } from "@/constants/schedule";
import type { AppUser } from "@/types/user";
import { processAvatar } from "@/utils/image";
import { PHOTO_CACHE_CONTROL } from "@/utils/photoFile";

function createAvatarPath(uid: string) {
  const uniqueId =
    typeof crypto !== "undefined" && "randomUUID" in crypto
      ? crypto.randomUUID()
      : `${Date.now()}`;
  return `avatars/${uid}/${uniqueId}`;
}

export async function updateUserAvatar(file: File, user: AppUser) {
  const storageRef = ref(storage, createAvatarPath(user.uid));
  await uploadBytes(storageRef, await processAvatar(file), {
    contentType: "image/jpeg",
    cacheControl: PHOTO_CACHE_CONTROL,
  });
  const downloadURL = await getDownloadURL(storageRef);

  const userRef = doc(db, "users", user.uid);
  await setDoc(
    userRef,
    {
      photoURL: downloadURL,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  // 既存の予約に反映
  const reservationsRef = collection(db, "reservations");
  const q = query(reservationsRef, where("userId", "==", user.uid));
  const snapshot = await getDocs(q);

  if (!snapshot.empty) {
    const batch = writeBatch(db);
    snapshot.forEach((docSnap) => {
      batch.update(docSnap.ref, { userAvatarUrl: downloadURL });
    });
    await batch.commit();
  }

  return downloadURL;
}

export async function updateUserProfileDetails({
  user,
  nickname,
  bio,
}: {
  user: AppUser;
  nickname: string;
  bio: string;
}) {
  const userRef = doc(db, "users", user.uid);
  await setDoc(
    userRef,
    {
      nickname,
      bio,
      updatedAt: serverTimestamp(),
    },
    { merge: true },
  );

  const reservationsRef = collection(db, "reservations");
  const q = query(reservationsRef, where("userId", "==", user.uid));
  const snapshot = await getDocs(q);

  if (!snapshot.empty) {
    const batch = writeBatch(db);
    snapshot.forEach((docSnap) => {
      batch.update(docSnap.ref, { userName: nickname || user.displayName || user.email });
    });
    await batch.commit();
  }
}

const CONTRACT_COLLECTION = "memberContracts";

// 優先部屋は管理者が memberContracts に設定する。未設定や不明な値は null を返す
export async function fetchPreferredRoom(email: string): Promise<SpaceKey | null> {
  const snapshot = await getDoc(doc(db, CONTRACT_COLLECTION, email));
  const room: unknown = snapshot.data()?.preferredRoom;
  return typeof room === "string" && Object.hasOwn(SPACES, room) ? (room as SpaceKey) : null;
}

export class UnregisteredMemberError extends Error {
  constructor() {
    super("このメールアドレスは登録されていません");
    this.name = "UnregisteredMemberError";
  }
}

// 事前登録（memberContracts）を確認し、users/{uid} を作成・更新する
export async function ensureUserProfile(user: User) {
  const email = user.email;

  if (!email) {
    throw new Error("メールアドレスが取得できませんでした。");
  }

  const contractSnapshot = await getDoc(doc(db, CONTRACT_COLLECTION, email));
  if (!contractSnapshot.exists()) {
    throw new UnregisteredMemberError();
  }

  const userDocRef = doc(db, "users", user.uid);
  const userDocSnapshot = await getDoc(userDocRef);

  const commonProfileFields = {
    uid: user.uid,
    email,
    displayName: user.displayName ?? "",
    updatedAt: serverTimestamp(),
  };

  if (userDocSnapshot.exists()) {
    await setDoc(userDocRef, commonProfileFields, { merge: true });
    return;
  }

  await setDoc(
    userDocRef,
    {
      ...commonProfileFields,
      // 管理者権限は Firebase コンソールで付与する（firestore.rules で本人の変更を禁止）
      isAdmin: false,
      photoURL: user.photoURL ?? "",
      nickname: user.displayName ?? "",
      bio: "",
      createdAt: serverTimestamp(),
      memberType: null,
      contributionSummary: {
        cleaningCount: 0,
        lastCleaningAt: null,
        weeklyUsageCount: 0,
      },
    },
    { merge: true },
  );
}
