import "@testing-library/jest-dom/vitest";
import { cleanup } from "@testing-library/react";
import { afterEach } from "vitest";

afterEach(() => cleanup());

// jsdom にない機能。要素は常に画面に見えているものとして扱う
window.matchMedia ??= (() => ({ matches: false })) as unknown as typeof window.matchMedia;
window.IntersectionObserver ??= class {
  constructor(private callback: IntersectionObserverCallback) {}
  observe() {
    this.callback(
      [{ isIntersecting: true } as IntersectionObserverEntry],
      this as unknown as IntersectionObserver,
    );
  }
  disconnect() {}
} as unknown as typeof IntersectionObserver;
