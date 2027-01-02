import { act, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { HistoryEntry, HistoryPhoto } from "@/types/history";
import type { AppUser } from "@/types/user";
import { buildUser } from "../fixtures";

const mocks = vi.hoisted(() => ({
  user: null as AppUser | null,
  fetchPage: vi.fn(),
  fetchEntry: vi.fn(),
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
  fetchHistoryPage: mocks.fetchPage,
  fetchHistoryEntry: mocks.fetchEntry,
  createHistoryEntry: mocks.create,
  updateHistoryEntry: mocks.update,
  deleteHistoryEntry: mocks.remove,
  addHistoryPhotos: mocks.addPhotos,
  deleteHistoryPhoto: mocks.removePhoto,
}));

import HistoryPage from "@/app/(protected)/history/page";

function buildPhoto(id: string, userId: string): HistoryPhoto {
  return {
    id,
    userId,
    url: `https://example.com/${id}.jpg`,
    thumbnailUrl: `https://example.com/${id}_thumb.jpg`,
    storagePath: id,
    width: 800,
    height: 600,
  };
}

function imageFile(name: string) {
  return new File(["x"], name, { type: "image/jpeg" });
}

const mine: HistoryEntry = {
  id: "h1",
  date: "2026-12-01",
  comment: "自分の記録",
  userId: "alice",
  createdAt: 1,
  photos: [buildPhoto("p1", "alice"), buildPhoto("p2", "bob")],
};
const others: HistoryEntry = {
  id: "h2",
  date: "2025-04-10",
  comment: "他の人の記録",
  userId: "bob",
  createdAt: 2,
  photos: [],
};

async function renderPage() {
  const view = render(<HistoryPage />);
  await waitFor(() => expect(screen.queryByText("読み込み中...")).toBeNull());
  return view;
}

function cursorAt(date: string) {
  return { get: () => date };
}

function comments() {
  return screen.getAllByRole("listitem").map((item) => item.querySelector("p")?.textContent);
}

describe("ヒストリー", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    vi.restoreAllMocks();
    mocks.user = buildUser();
    mocks.fetchPage.mockReset().mockResolvedValue({ entries: [mine, others], nextCursor: null });
    mocks.fetchEntry.mockReset().mockResolvedValue(null);
    mocks.create.mockResolvedValue("new");
    mocks.update.mockResolvedValue(undefined);
    mocks.remove.mockResolvedValue(undefined);
    mocks.addPhotos.mockResolvedValue(undefined);
    mocks.removePhoto.mockResolvedValue(undefined);
    let count = 0;
    URL.createObjectURL = vi.fn(() => `blob:${(count += 1)}`);
    URL.revokeObjectURL = vi.fn();
  });

  it("年月日・コメント・小さい写真を表示する", async () => {
    await renderPage();
    const [first, second] = screen.getAllByRole("listitem");
    expect(first).toHaveTextContent("2026年12月1日自分の記録");
    expect(within(first).getByRole("img", { name: "2026年12月1日の写真1" })).toHaveAttribute(
      "src",
      "https://example.com/p1_thumb.jpg",
    );
    expect(first).toHaveTextContent("1 / 2");
    expect(second).toHaveTextContent("2025年4月10日他の人の記録");
    expect(within(second).queryByRole("img")).toBeNull();
  });

  it("編集と削除は本人の記録だけ、管理者はすべてに表示する", async () => {
    const { unmount } = await renderPage();
    expect(screen.getAllByRole("button", { name: /の記録を編集/ })).toHaveLength(1);
    expect(screen.getAllByRole("button", { name: /の記録を削除/ })).toHaveLength(1);
    unmount();
    mocks.user = buildUser({ uid: "admin", isAdmin: true });
    await renderPage();
    expect(screen.getAllByRole("button", { name: /の記録を編集/ })).toHaveLength(2);
  });

  it("新しい記録を登録すると画面を閉じる", async () => {
    await renderPage();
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
    await renderPage();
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
    mocks.fetchEntry.mockResolvedValue({ ...others, photos: [buildPhoto("p5", "alice")] });
    await renderPage();
    const files = [imageFile("1.jpg"), imageFile("2.jpg")];
    const picker = screen.getByLabelText("2025年4月10日の記録に写真を追加");
    await userEvent.upload(picker, files);
    expect(mocks.addPhotos).toHaveBeenCalledWith("alice", others, files);
    expect(screen.getByRole("img", { name: "2025年4月10日の写真" })).toBeInTheDocument();

    await userEvent.upload(picker, Array.from({ length: 11 }, (_, i) => imageFile(`${i}.jpg`)));
    expect(screen.getByRole("alert")).toHaveTextContent("10枚まで");
    expect(mocks.addPhotos).toHaveBeenCalledTimes(1);
  });

  it("写真を大きく表示し、消せる写真にだけ削除を出す", async () => {
    vi.spyOn(window, "confirm").mockReturnValue(true);
    const shared = { ...others, photos: [buildPhoto("p3", "bob"), buildPhoto("p4", "alice")] };
    mocks.fetchPage.mockResolvedValue({ entries: [shared], nextCursor: null });
    mocks.fetchEntry.mockResolvedValue({ ...shared, photos: [shared.photos[0]] });
    await renderPage();
    await userEvent.click(screen.getByRole("button", { name: "2025年4月10日の写真1" }));
    const viewer = within(screen.getByRole("dialog"));
    expect(viewer.getByRole("img")).toHaveAttribute("src", "https://example.com/p3.jpg");
    expect(viewer.queryByRole("button", { name: "写真を削除" })).toBeNull();
    await userEvent.click(viewer.getByRole("button", { name: "次の写真" }));
    await userEvent.click(viewer.getByRole("button", { name: "写真を削除" }));
    expect(mocks.removePhoto).toHaveBeenCalledWith(shared.photos[1]);
    expect(await viewer.findByText(/1 \/ 1/)).toBeInTheDocument();
    await userEvent.keyboard("{Escape}");
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("削除は確認してから行う", async () => {
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    await renderPage();
    await userEvent.click(screen.getByRole("button", { name: /の記録を削除/ }));
    expect(mocks.remove).not.toHaveBeenCalled();
    confirm.mockReturnValue(true);
    await userEvent.click(screen.getByRole("button", { name: /の記録を削除/ }));
    expect(mocks.remove).toHaveBeenCalledWith(mine);
  });

  it("続きがあれば自動で読み込み、最後まで読んだら止まる", async () => {
    const cursor = cursorAt("2026-12-01");
    mocks.fetchPage
      .mockResolvedValueOnce({ entries: [mine], nextCursor: cursor })
      .mockResolvedValueOnce({ entries: [others], nextCursor: null });
    await renderPage();
    expect(comments()).toEqual(["自分の記録", "他の人の記録"]);
    expect(mocks.fetchPage.mock.calls).toEqual([[null], [cursor]]);
  });

  it("画面の下に近づくまでは続きを読み込まない", async () => {
    let reach = () => {};
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: (entries: { isIntersecting: boolean }[]) => void) {
          reach = () => callback([{ isIntersecting: true }]);
        }
        observe() {}
        disconnect() {}
      },
    );
    mocks.fetchPage
      .mockResolvedValueOnce({ entries: [{ ...mine, photos: [] }], nextCursor: cursorAt("2026-12-01") })
      .mockResolvedValueOnce({ entries: [others], nextCursor: null });
    render(<HistoryPage />);
    expect(mocks.fetchPage).not.toHaveBeenCalled();
    act(() => reach());
    await screen.findByText("自分の記録");
    expect(mocks.fetchPage).toHaveBeenCalledTimes(1);
    act(() => reach());
    await screen.findByText("他の人の記録");
    vi.unstubAllGlobals();
  });

  it("登録した記録だけを読み直し、日付の順に並べる", async () => {
    mocks.fetchEntry.mockResolvedValue({ ...mine, id: "new", comment: "間の記録", date: "2026-01-01" });
    await renderPage();
    await userEvent.click(screen.getByRole("button", { name: "新規登録" }));
    await userEvent.type(screen.getByLabelText("コメント"), "間の記録");
    await userEvent.click(screen.getByRole("button", { name: "登録する" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(comments()).toEqual(["自分の記録", "間の記録", "他の人の記録"]);
    expect(mocks.fetchEntry).toHaveBeenCalledWith("new");
    expect(mocks.fetchPage).toHaveBeenCalledTimes(1);
  });

  it("取得できないときは理由を表示し、もう一度読み込める", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.fetchPage.mockRejectedValueOnce(new Error("unavailable"));
    await renderPage();
    expect(await screen.findByRole("alert")).toHaveTextContent("ヒストリーを取得できませんでした");
    await userEvent.click(screen.getByRole("button", { name: "もう一度読み込む" }));
    expect(await screen.findByText("自分の記録")).toBeInTheDocument();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});
