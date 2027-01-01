import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  push: vi.fn(),
  replace: vi.fn(),
  signInWithPopup: vi.fn(),
  signOut: vi.fn(),
  ensureUserProfile: vi.fn(),
}));

vi.mock("next/navigation", () => {
  const router = { push: mocks.push, replace: mocks.replace };
  return { useRouter: () => router };
});
vi.mock("firebase/auth", () => ({
  GoogleAuthProvider: class {
    setCustomParameters() {}
  },
  signInWithPopup: mocks.signInWithPopup,
  signOut: mocks.signOut,
}));
vi.mock("@/lib/firebaseConfig", () => ({ auth: { currentUser: null } }));
vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ user: null, isLoading: false, isAuthenticated: false }),
}));
vi.mock("@/services/profile", () => ({
  ensureUserProfile: mocks.ensureUserProfile,
  UnregisteredMemberError: class extends Error {
    constructor() {
      super("このメールアドレスは登録されていません");
    }
  },
}));

import LoginPage from "@/app/login/page";
import { UnregisteredMemberError } from "@/services/profile";

describe("LoginPage", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.signInWithPopup.mockResolvedValue({ user: { uid: "alice" } });
  });

  it("会員がログインするとホームへ移動する", async () => {
    mocks.ensureUserProfile.mockResolvedValue(undefined);
    render(<LoginPage />);
    await userEvent.click(screen.getByRole("button", { name: "Googleでログイン" }));
    await waitFor(() => expect(mocks.push).toHaveBeenCalledWith("/"));
  });

  it("未登録の人はログアウトさせて理由を表示する", async () => {
    mocks.ensureUserProfile.mockRejectedValue(new UnregisteredMemberError());
    render(<LoginPage />);
    await userEvent.click(screen.getByRole("button", { name: "Googleでログイン" }));
    expect(await screen.findByText("このメールアドレスは登録されていません")).toBeInTheDocument();
    expect(mocks.signOut).toHaveBeenCalled();
    expect(mocks.push).not.toHaveBeenCalled();
  });
});
