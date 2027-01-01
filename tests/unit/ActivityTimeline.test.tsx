import { render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildUser } from "../fixtures";

const mocks = vi.hoisted(() => ({ fetchLogs: vi.fn(), fetchLatest: vi.fn(), markSeen: vi.fn() }));
vi.mock("@/services/commons", () => ({ fetchActivityLogs: mocks.fetchLogs }));
vi.mock("@/services/commonsUnread", () => ({
  fetchLatestActivityCreatedAt: mocks.fetchLatest,
  markActivitiesSeen: mocks.markSeen,
}));
vi.mock("@/components/commons/ActivityTimelineCard", () => ({ ActivityCard: () => null }));

import { ActivityTimeline } from "@/components/commons/ActivityTimeline";

const latest = { seconds: 1 };
const EMPTY_MESSAGE = "まだアクティビティが投稿されていません。";

describe("コモンズの既読", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.fetchLogs.mockResolvedValue({ logs: [], nextCursor: null });
    mocks.fetchLatest.mockResolvedValue(latest);
    mocks.markSeen.mockResolvedValue(undefined);
  });

  it("一覧を読み込むと、会員情報が後から届いても既読にする", async () => {
    const { rerender } = render(<ActivityTimeline currentUser={null} refreshKey={0} definitions={[]} />);
    await screen.findByText(EMPTY_MESSAGE);
    expect(mocks.markSeen).not.toHaveBeenCalled();
    rerender(<ActivityTimeline currentUser={buildUser()} refreshKey={0} definitions={[]} />);
    await waitFor(() => expect(mocks.markSeen).toHaveBeenCalledWith("alice", latest));
    expect(mocks.fetchLogs).toHaveBeenCalledTimes(1);
  });

  it("特定の会員の投稿だけを見たときは既読にしない", async () => {
    render(
      <ActivityTimeline currentUser={buildUser()} refreshKey={0} definitions={[]} initialUserFilter="bob" />,
    );
    await screen.findByText(EMPTY_MESSAGE);
    expect(mocks.fetchLatest).not.toHaveBeenCalled();
    expect(mocks.markSeen).not.toHaveBeenCalled();
  });

  it("既読の位置を取得できなくても一覧は表示する", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.fetchLatest.mockRejectedValue(new Error("offline"));
    render(<ActivityTimeline currentUser={buildUser()} refreshKey={0} definitions={[]} />);
    expect(await screen.findByText(EMPTY_MESSAGE)).toBeInTheDocument();
    expect(mocks.markSeen).not.toHaveBeenCalled();
  });
});
