// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { motionMs, play } from "./motion";

function setReduced(reduce: boolean) {
  vi.stubGlobal("matchMedia", (q: string) => ({ matches: reduce && q.includes("reduce"), media: q, addEventListener() {}, removeEventListener() {} }));
}

afterEach(() => {
  vi.unstubAllGlobals();
  document.documentElement.removeAttribute("style");
});

describe("motionMs", () => {
  it("reads the token from the stylesheet", () => {
    setReduced(false);
    document.documentElement.style.setProperty("--bp-base", "200ms");
    document.documentElement.style.setProperty("--bp-slow", "0.24s");
    expect(motionMs("base")).toBe(200);
    expect(motionMs("slow")).toBe(240);
  });

  it("is 0 under reduced motion, whatever the token says", () => {
    setReduced(true);
    document.documentElement.style.setProperty("--bp-base", "200ms");
    expect(motionMs("base")).toBe(0);
  });

  it("is 0 without the stylesheet, so nothing animates in tests or before styles load", () => {
    setReduced(false);
    expect(motionMs("fast")).toBe(0);
  });
});

describe("play", () => {
  it("does not animate at 0ms and resolves at once, so the end state applies", async () => {
    const el = document.createElement("div");
    const animate = vi.fn<() => void>();
    Object.defineProperty(el, "animate", { value: animate });
    await play(el, [{ opacity: 0 }, { opacity: 1 }], 0);
    expect(animate).not.toHaveBeenCalled();
  });

  it("resolves even when the animation is cancelled", async () => {
    const el = document.createElement("div");
    Object.defineProperty(el, "animate", { value: () => ({ finished: Promise.reject(new DOMException("cancelled", "AbortError")) }) });
    await expect(play(el, [{ opacity: 1 }], 140)).resolves.toBeUndefined();
  });
});
