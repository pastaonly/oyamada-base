import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import type { AppUser } from "@/types/user";
import { buildUser } from "../fixtures";

const current = vi.hoisted(() => ({ user: null as AppUser | null }));
vi.mock("next/navigation", () => ({ useSearchParams: () => new URLSearchParams() }));
vi.mock("@/hooks/useUserProfile", () => ({
  useUserProfile: () => ({ userProfile: current.user, isLoading: false }),
}));
vi.mock("@/hooks/useActivityDefinitions", () => {
  const result = { definitions: [], isLoading: false, error: null };
  return { useActivityDefinitions: () => result };
});
vi.mock("@/services/commons", () => ({}));
vi.mock("@/components/commons/ActivityTimeline", () => ({ ActivityTimeline: () => null }));

import CommonsPage from "@/app/(protected)/commons/page";

describe("コモンズ", () => {
  it("管理者は活動の種類がまだ無くても管理画面を開ける", async () => {
    current.user = buildUser({ isAdmin: true });
    render(<CommonsPage />);
    expect(screen.queryByRole("dialog")).toBeNull();
    await userEvent.click(screen.getByRole("button", { name: "アクティビティ管理" }));
    expect(screen.getByRole("dialog")).toHaveTextContent("登録済みアクティビティ");
    await userEvent.click(screen.getByRole("button", { name: "閉じる" }));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("一般の会員には管理ボタンを表示しない", () => {
    current.user = buildUser();
    render(<CommonsPage />);
    expect(screen.queryByRole("button", { name: "アクティビティ管理" })).toBeNull();
  });
});
