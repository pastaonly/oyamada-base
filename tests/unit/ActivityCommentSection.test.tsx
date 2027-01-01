import { act, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { ActivityComment } from "@/types/commons";
import { buildUser } from "../fixtures";

const mocks = vi.hoisted(() => ({ listen: vi.fn(), create: vi.fn() }));
vi.mock("@/services/commons", () => ({
  listenActivityComments: mocks.listen,
  createActivityComment: mocks.create,
  updateActivityComment: vi.fn(),
  deleteActivityComment: vi.fn(),
}));

import { ActivityCommentSection } from "@/components/commons/ActivityCommentSection";

const comment: ActivityComment = {
  id: "c1",
  logId: "log1",
  body: "ありがとう",
  createdAt: new Date("2027-01-01T10:00:00+09:00"),
  updatedAt: null,
  user: { userId: "bob", displayName: "ボブ", avatarUrl: "" },
};

describe("ActivityCommentSection", () => {
  let emit: (comments: ActivityComment[], metadata: { fromCache: boolean }) => void;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.listen.mockImplementation((_logId, callback) => {
      emit = callback;
      return () => {};
    });
  });

  it("コメントを表示し、件数はサーバーと同期したときだけ通知する", () => {
    const onCountChange = vi.fn();
    render(
      <ActivityCommentSection logId="log1" currentUser={buildUser()} onCountChange={onCountChange} />,
    );
    act(() => emit([], { fromCache: true }));
    expect(onCountChange).not.toHaveBeenCalled();
    act(() => emit([comment], { fromCache: false }));
    expect(onCountChange).toHaveBeenCalledWith(1);
    expect(screen.getByText("ありがとう")).toBeInTheDocument();
  });

  it("入力したコメントを投稿する", async () => {
    mocks.create.mockResolvedValue(undefined);
    render(<ActivityCommentSection logId="log1" currentUser={buildUser()} />);
    await userEvent.type(screen.getByRole("textbox"), " おつかれさま ");
    await userEvent.click(screen.getByRole("button", { name: /投稿|送信|コメント/ }));
    await waitFor(() =>
      expect(mocks.create).toHaveBeenCalledWith({
        logId: "log1",
        input: { body: "おつかれさま" },
        user: buildUser(),
      }),
    );
  });
});
