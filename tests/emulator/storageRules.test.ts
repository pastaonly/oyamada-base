import { assertFails, assertSucceeds, type RulesTestEnvironment } from "@firebase/rules-unit-testing";
import { deleteObject, getBytes, ref, uploadBytes } from "firebase/storage";
import { afterAll, afterEach, beforeAll, beforeEach, describe, it } from "vitest";
import { connectAs, createTestEnvironment, disconnectAll, resetData } from "./helpers";

const image = new Uint8Array([1, 2, 3]);

describe.each(["activityLogs", "historyEntries/carol"])("storage.rules の %s", (folder) => {
  const PHOTO = `${folder}/alice/log1/photo.jpg`;
  let env: RulesTestEnvironment;
  beforeAll(async () => {
    env = await createTestEnvironment();
  });
  beforeEach(async () => {
    await resetData(env);
    await uploadBytes(ref(connectAs("alice").storage, PHOTO), image);
  });
  afterEach(() => disconnectAll());
  afterAll(() => env.cleanup());

  it("写真を読めるのは会員だけ", async () => {
    await assertSucceeds(getBytes(ref(connectAs("bob").storage, PHOTO)));
    await assertFails(getBytes(ref(connectAs("stranger").storage, PHOTO)));
  });

  it("未登録の人は自分のフォルダにも保存できない", async () => {
    const { storage } = connectAs("stranger");
    await assertFails(uploadBytes(ref(storage, `${folder}/stranger/log1/photo.jpg`), image));
    await assertFails(uploadBytes(ref(storage, "avatars/stranger/a"), image));
  });

  it("他の会員の写真は変更も削除もできない", async () => {
    const { storage } = connectAs("bob");
    await assertFails(uploadBytes(ref(storage, PHOTO), image));
    await assertFails(deleteObject(ref(storage, PHOTO)));
    await assertFails(uploadBytes(ref(storage, "avatars/alice/a"), image));
  });

  it("本人は自分の写真を削除でき、プロフィール画像を保存できる", async () => {
    const { storage } = connectAs("alice");
    await assertSucceeds(uploadBytes(ref(storage, "avatars/alice/a"), image));
    await assertSucceeds(deleteObject(ref(storage, PHOTO)));
  });

  it("管理者は他の会員の写真を削除できる", async () => {
    await assertSucceeds(deleteObject(ref(connectAs("admin").storage, PHOTO)));
  });
});
