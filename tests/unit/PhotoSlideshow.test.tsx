import { act, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PhotoSlideshow } from "@/components/history/PhotoSlideshow";

const photos = ["a", "b", "c"].map((id) => ({
  id,
  userId: "alice",
  url: `https://example.com/${id}.jpg`,
  storagePath: id,
  width: 800,
  height: 600,
}));

function wait(ms: number) {
  act(() => {
    vi.advanceTimersByTime(ms);
  });
}

// 読み上げの対象になるのは、中央の1枚だけ
function currentPhoto() {
  return screen.getByRole("img").getAttribute("alt");
}

describe("写真のスライドショー", () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it("4秒ごとに次の写真へ進み、最後の次は最初に戻る", () => {
    render(<PhotoSlideshow photos={photos} label="写真" isAutoPlay onOpen={() => {}} />);
    expect(currentPhoto()).toBe("写真1");
    wait(3900);
    expect(currentPhoto()).toBe("写真1");
    wait(100);
    expect(currentPhoto()).toBe("写真2");
    wait(4000);
    wait(4000);
    expect(currentPhoto()).toBe("写真1");
  });

  it("停止を押すと止まり、矢印で前後に動かせる", () => {
    const onOpen = vi.fn();
    render(<PhotoSlideshow photos={photos} label="写真" isAutoPlay onOpen={onOpen} />);
    fireEvent.click(screen.getByRole("button", { name: "停止" }));
    wait(20000);
    expect(currentPhoto()).toBe("写真1");
    fireEvent.click(screen.getByRole("button", { name: "前の写真" }));
    expect(currentPhoto()).toBe("写真3");
    fireEvent.click(screen.getByRole("button", { name: "写真3" }));
    expect(onOpen).toHaveBeenCalledWith(2);
  });

  it("自動再生を切っているときや、動きを減らす設定のときは動かない", () => {
    const { unmount } = render(
      <PhotoSlideshow photos={photos} label="写真" isAutoPlay={false} onOpen={() => {}} />,
    );
    wait(20000);
    expect(currentPhoto()).toBe("写真1");
    unmount();
    vi.stubGlobal("matchMedia", () => ({ matches: true }));
    render(<PhotoSlideshow photos={photos} label="写真" isAutoPlay onOpen={() => {}} />);
    wait(20000);
    expect(currentPhoto()).toBe("写真1");
  });

  it("1枚だけなら、切り替えの操作を出さない", () => {
    render(<PhotoSlideshow photos={[photos[0]]} label="写真" isAutoPlay onOpen={() => {}} />);
    expect(currentPhoto()).toBe("写真");
    expect(screen.getAllByRole("button")).toHaveLength(1);
  });
});
