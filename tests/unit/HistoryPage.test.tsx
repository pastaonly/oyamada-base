import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryEntry, HistoryPhoto } from "@/types/history";
import type { AppUser } from "@/types/user";
import { buildUser } from "../fixtures";

const mocks = vi.hoisted(() => ({
  user: null as AppUser | null,
  subscribe: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  remove: vi.fn(),
  addPhotos: vi.fn(),
  removePhoto: vi.fn(),
}));
vi.mock("@/hooks/useUserProfile", () => ({
  useUserProfile: () => ({ userProfile: mocks.user, isLoading: false }),
}));
vi.mock("@/services/history", () => ({
  subscribeHistoryEntries: mocks.subscribe,
  createHistoryEntry: mocks.create,
  updateHistoryEntry: mocks.update,
  deleteHistoryEntry: mocks.remove,
  addHistoryPhotos: mocks.addPhotos,
  deleteHistoryPhoto: mocks.removePhoto,
}));

import HistoryPage from "@/app/(protected)/history/page";

function buildPhoto(id: string, userId: string): HistoryPhoto {
  return { id, userId, url: `https://example.com/${id}.jpg`, storagePath: id, width: 800, height: 600 };
}

function imageFile(name: string) {
  return new File(["x"], name, { type: "image/jpeg" });
}

const mine: HistoryEntry = {
  id: "h1",
  date: "2026-12-01",
  comment: "自分の記録",
  userId: "alice",
  photos: [buildPhoto("p1", "alice"), buildPhoto("p2", "bob")],
};
const others: HistoryEntry = {
  id: "h2",
  date: "2025-04-10",
  comment: "他の人の記録",
  userId: "bob",
  photos: [],
};

describe("ヒストリー", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    mocks.user = buildUser();
    mocks.subscribe.mockImplementation((callback) => {
      callback([mine, others]);
      return () => {};
    });
    mocks.create.mockResolvedValue(undefined);
    mocks.update.mockResolvedValue(undefined);
    mocks.remove.mockResolvedValue(undefined);
    mocks.addPhotos.mockResolvedValue(undefined);
    mocks.removePhoto.mockResolvedValue(undefined);
    let count = 0;
    URL.createObjectURL = vi.fn(() => `blob:${(count += 1)}`);
    URL.revokeObjectURL = vi.fn();
  });

  it("年月日・コメント・写真を届いた順に表示する", () => {
    render(<HistoryPage />);
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("2026年12月1日自分の記録");
    expect(within(first).getByRole("img", { name: "2026年12月1日の写真1" })).toBeInTheDocument();
    expect(first).toHaveTextContent("1 / 2");
    expect(second).toHaveTextContent("2025年4月10日他の人の記録");
    expect(within(second).queryByRole("img")).toBeNull();
  });

  it("編集と削除は本人の記録だけ、管理者はすべてに表示する", () => {
    const { unmount } = render(<HistoryPage />);
    expect(screen.getAllByRole("button", { name: /の記録を編集/ })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /の記録を削除/ })).toHaveLength(1);
    unmount();
    mocks.user = buildUser({ uid: "admin", isAdmin: true });
    render(<HistoryPage />);
    expect(screen.getAllByRole("button", { name: /の記録を編集/ })).toHaveLength(2);
  });

  it("新しい記録を登録すると画面を閉じる", async () => {
    render(<HistoryPage />);
    await userEvent.click(screen.getByRole("button", { name: "新規登録" }));
    const date = screen.getByLabelText("年月日");
    await userEvent.clear(date);
    await userEvent.type(date, "2024-08-18");
    await userEvent.type(screen.getByLabelText("コメント"), " 開所しました ");
    await userEvent.click(screen.getByRole("button", { name: "登録する" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(mocks.create).toHaveBeenCalledWith("alice", {
      date: "2024-08-18",
      comment: "開所しました",
      newPhotos: [],
      removedPhotos: [],
    });
  });

  it("編集で写真を外して追加でき、保存に失敗したら入力を残して理由を表示する", async () => {
    mocks.update.mockRejectedValue(new Error("通信エラー"));
    render(<HistoryPage />);
    await userEvent.click(screen.getByRole("button", { name: /の記録を編集/ }));
    const dialog = within(screen.getByRole("dialog"));
    await userEvent.click(dialog.getByRole("button", { name: "写真1を外す" }));
    const file = imageFile("new.jpg");
    await userEvent.upload(dialog.getByLabelText("写真を選択"), file);
    expect(dialog.getAllByRole("img")).toHaveLength(2);
    await userEvent.click(dialog.getByRole("button", { name: "更新する" }));
    expect(await dialog.findByText("通信エラー")).toBeInTheDocument();
    expect(dialog.getByLabelText("コメント")).toHaveValue("自分の記録");
    expect(mocks.update).toHaveBeenCalledWith(
      "alice",
      mine,
      expect.objectContaining({ newPhotos: [file], removedPhotos: [mine.photos[0]] }),
    );
  });

  it("他の人の記録にも写真を複数追加できる", async () => {
    render(<HistoryPage />);
    const files = [imageFile("1.jpg"), imageFile("2.jpg")];
    const picker = screen.getByLabelText("2025年4月10日の記録に写真を追加");
    await userEvent.upload(picker, files);
    expect(mocks.addPhotos).toHaveBeenCalledWith("alice", others, files);

    await userEvent.upload(picker, Array.from({ length: 11 }, (_, i) => imageFile(`${i}.jpg`)));
    expect(screen.getByRole("alert")).toHaveTextContent("10枚まで");
    expect(mocks.addPhotos).toHaveBeenCalledTimes(1);
  });

  it("写真を大きく表示し、消せる写真にだけ削除を出す", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const shared = { ...others, photos: [buildPhoto("p3", "bob"), buildPhoto("p4", "alice")] };
    mocks.subscribe.mockImplementation((callback) => {
      callback([shared]);
      return () => {};
    });
    render(<HistoryPage />);
    await userEvent.click(screen.getByRole("button", { name: "2025年4月10日の写真1" }));
    const viewer = within(screen.getByRole("dialog"));
    expect(viewer.queryByRole("button", { name: "写真を削除" })).toBeNull();
    await userEvent.click(viewer.getByRole("button", { name: "次の写真" }));
    await userEvent.click(viewer.getByRole("button", { name: "写真を削除" }));
    expect(mocks.removePhoto).toHaveBeenCalledWith(shared.photos[1]);
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("削除は確認してから行う", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    render(<HistoryPage />);
    await userEvent.click(screen.getByRole("button", { name: /の記録を削除/ }));
    expect(mocks.remove).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await userEvent.click(screen.getByRole("button", { name: /の記録を削除/ }));
    expect(mocks.remove).toHaveBeenCalledWith(mine);
  });

  it("取得できないときは理由を表示する", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.subscribe.mockImplementation((_callback, onError) => {
      onError(new Error("permission-denied"));
      return () => {};
    });
    render(<HistoryPage />);
    expect(screen.getByRole("alert")).toHaveTextContent("ヒストリーを取得できませんでした");
  });
});
