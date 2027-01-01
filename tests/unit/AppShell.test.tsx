import { act, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useEffect } from "react";
import { beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ pathname: "/", subscribe: vi.fn(), unsubscribe: vi.fn() }));
vi.mock("next/navigation", () => ({ usePathname: () => mocks.pathname }));
vi.mock("next/link", () => ({
  default: ({ href, onClick, children, ...rest }: React.ComponentProps<"a">) => (
    <a
      href={href}
      onClick={(event) => {
        event.preventDefault();
        onClick?.(event);
      }}
      {...rest}
    >
      {children}
    </a>
  ),
}));
vi.mock("@/components/auth/AuthProvider", () => ({ useAuth: () => ({ user: { uid: "alice" } }) }));
vi.mock("@/components/profile/UserProfileBadge", () => ({ UserProfileBadge: () => null }));
vi.mock("@/services/commonsUnread", () => ({ subscribeUnreadActivityCount: mocks.subscribe }));

import { AppShell } from "@/components/layout/AppShell";

describe("上部メニューの新着バッジ", () => {
  let emit: (count: number) => void;
  const onMount = vi.fn();
  function Content() {
    useEffect(() => onMount(), []);
    return null;
  }

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.pathname = "/";
    mocks.subscribe.mockImplementation((_userId, callback) => {
      emit = callback;
      return mocks.unsubscribe;
    });
  });

  it("新着の件数を表示し、0件になると消える", () => {
    const { unmount } = render(<AppShell>{null}</AppShell>);
    expect(mocks.subscribe).toHaveBeenCalledWith("alice", expect.any(Function));
    expect(screen.queryByText("新着")).toBeNull();
    act(() => emit(3));
    expect(screen.getByRole("link", { name: /コモンズ/ })).toHaveTextContent("コモンズ新着3件");
    expect(screen.getByRole("link", { name: "メンバー" })).toBeInTheDocument();
    act(() => emit(0));
    expect(screen.queryByText("新着")).toBeNull();
    unmount();
    expect(mocks.unsubscribe).toHaveBeenCalled();
  });

  it("10件以上は9+と表示する", () => {
    render(<AppShell>{null}</AppShell>);
    act(() => emit(9));
    expect(screen.getByRole("link", { name: /コモンズ/ })).toHaveTextContent("コモンズ新着9件");
    act(() => emit(10));
    expect(screen.getByRole("link", { name: /コモンズ/ })).toHaveTextContent("コモンズ新着9+件");
  });

  it("コモンズを開いたまま新着が届いたら、押すと読み込み直す", async () => {
    mocks.pathname = "/commons";
    render(
      <AppShell>
        <Content />
      </AppShell>,
    );
    const link = screen.getByRole("link", { name: /コモンズ/ });
    await userEvent.click(link);
    expect(onMount).toHaveBeenCalledTimes(1);
    act(() => emit(1));
    await userEvent.click(link);
    expect(onMount).toHaveBeenCalledTimes(2);
  });
});
