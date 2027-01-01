import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { buildUser } from "../fixtures";

const mocks = vi.hoisted(() => ({
  subscribe: vi.fn(),
  toggle: vi.fn(),
  fetchPreferredRoom: vi.fn(),
}));

vi.mock("@/hooks/useUserProfile", async () => {
  const { buildUser: build } = await import("../fixtures");
  const result = { userProfile: build(), isLoading: false };
  return { useUserProfile: () => result };
});
vi.mock("@/services/profile", () => ({ fetchPreferredRoom: mocks.fetchPreferredRoom }));
vi.mock("@/services/reservations", () => ({
  reservationCellKey: (date: string, space: string, slot: string) => `${date}_${space}_${slot}`,
  subscribeReservationsByDateRange: mocks.subscribe,
  toggleReservation: mocks.toggle,
  setReservationComment: vi.fn(),
  clearReservationComment: vi.fn(),
}));

import Home from "@/app/(protected)/page";

const ROOM_NAMES = ["手前の部屋", "奥の部屋", "リビング"];

function roomTabs() {
  return screen
    .getAllByRole("button")
    .map((button) => button.textContent ?? "")
    .filter((text) => ROOM_NAMES.includes(text));
}

describe("ホーム", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.subscribe.mockImplementation((_start, _end, callback) => {
      callback({});
      return () => {};
    });
    mocks.toggle.mockResolvedValue("created");
    mocks.fetchPreferredRoom.mockResolvedValue(null);
  });

  async function renderHome() {
    render(<Home />);
    await screen.findByRole("button", { name: "リビング" });
  }

  it("優先部屋がなければ通常の順番で表示する", async () => {
    await renderHome();
    expect(roomTabs()).toEqual(ROOM_NAMES);
  });

  it("優先部屋を先頭に並べ、最初から選んだ状態にする", async () => {
    mocks.fetchPreferredRoom.mockResolvedValue("back");
    await renderHome();
    expect(mocks.fetchPreferredRoom).toHaveBeenCalledWith("alice@example.com");
    expect(roomTabs()).toEqual(["奥の部屋", "手前の部屋", "リビング"]);
    await userEvent.click(screen.getAllByRole("button", { name: "―" })[0]);
    await waitFor(() =>
      expect(mocks.toggle).toHaveBeenCalledWith(expect.objectContaining({ space: "back" })),
    );
  });

  it("優先部屋を取得できなくても予約画面を表示する", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    mocks.fetchPreferredRoom.mockRejectedValue(new Error("offline"));
    await renderHome();
    expect(roomTabs()).toEqual(ROOM_NAMES);
  });

  it("枠を押すと表示中の部屋を予約する", async () => {
    await renderHome();
    await userEvent.click(screen.getByRole("button", { name: "リビング" }));
    await userEvent.click(screen.getAllByRole("button", { name: "―" })[0]);
    await waitFor(() =>
      expect(mocks.toggle).toHaveBeenCalledWith(
        expect.objectContaining({ space: "living", user: buildUser() }),
      ),
    );
  });

  it("他の会員が予約済みなら知らせる", async () => {
    mocks.toggle.mockResolvedValue("blocked");
    await renderHome();
    await userEvent.click(screen.getAllByRole("button", { name: "―" })[0]);
    expect(await screen.findByText("他の会員がすでに予約しています")).toBeInTheDocument();
  });
});
