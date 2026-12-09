import { afterEach, describe, expect, it, vi } from "vitest";
import { ariaShortcut, formatShortcut, isApplePlatform, isModOnly, shortcutKeys } from "./platform";

const MAC_UA = "Mozilla/5.0 (Macintosh; Intel Mac OS X 15_5) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/19.0 Safari/605.1.15";
const WIN_UA = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";
const LINUX_UA = "Mozilla/5.0 (X11; Linux x86_64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/143.0.0.0 Safari/537.36";

function stubNavigator(nav: { platform?: string; userAgent?: string; userAgentData?: { platform: string } }) {
  vi.stubGlobal("navigator", { platform: "", userAgent: "", ...nav });
}

afterEach(() => vi.unstubAllGlobals());

describe("isApplePlatform", () => {
  it("prefers userAgentData.platform", () => {
    stubNavigator({ userAgentData: { platform: "macOS" }, platform: "Win32" });
    expect(isApplePlatform()).toBe(true);
    stubNavigator({ userAgentData: { platform: "Windows" }, platform: "MacIntel" });
    expect(isApplePlatform()).toBe(false);
  });

  it("falls back to navigator.platform, then the user agent", () => {
    stubNavigator({ platform: "MacIntel" });
    expect(isApplePlatform()).toBe(true);
    stubNavigator({ platform: "iPhone" });
    expect(isApplePlatform()).toBe(true);
    stubNavigator({ platform: "Win32", userAgent: WIN_UA });
    expect(isApplePlatform()).toBe(false);
    stubNavigator({ platform: "Linux x86_64", userAgent: LINUX_UA });
    expect(isApplePlatform()).toBe(false);
    stubNavigator({ userAgent: MAC_UA });
    expect(isApplePlatform()).toBe(true);
    stubNavigator({ userAgent: LINUX_UA });
    expect(isApplePlatform()).toBe(false);
  });

  it("is false without a navigator, or when reading it throws", () => {
    vi.stubGlobal("navigator", undefined);
    expect(isApplePlatform()).toBe(false);
    vi.stubGlobal("navigator", {
      get userAgentData(): never {
        throw new Error("blocked");
      },
    });
    expect(isApplePlatform()).toBe(false);
  });
});

describe("shortcut labels on Apple devices", () => {
  it("uses symbols in Apple's modifier order", () => {
    stubNavigator({ userAgentData: { platform: "macOS" } });
    expect(formatShortcut(["Mod", "Enter"])).toBe("⌘↩");
    expect(formatShortcut(["Mod", "B"])).toBe("⌘B");
    expect(formatShortcut(["Mod", "Shift", "S"])).toBe("⇧⌘S");
    expect(formatShortcut(["Mod", "Alt", "2"])).toBe("⌥⌘2");
    expect(formatShortcut(["Mod", "k"])).toBe("⌘K");
    expect(shortcutKeys(["Mod", "Enter"])).toEqual(["⌘", "↩"]);
    expect(ariaShortcut(["Mod", "Enter"])).toBe("Meta+Enter");
    expect(ariaShortcut(["Mod", "Shift", "S"])).toBe("Shift+Meta+S");
  });

  it("matches Command, not Control, as Mod", () => {
    stubNavigator({ userAgentData: { platform: "macOS" } });
    expect(isModOnly({ metaKey: true, ctrlKey: false, altKey: false, shiftKey: false })).toBe(true);
    expect(isModOnly({ metaKey: false, ctrlKey: true, altKey: false, shiftKey: false })).toBe(false);
  });
});

describe("shortcut labels on Windows and Linux", () => {
  for (const [name, nav] of [
    ["Windows", { userAgentData: { platform: "Windows" } }],
    ["Linux", { platform: "Linux x86_64", userAgent: LINUX_UA }],
  ] as const) {
    it(`spells keys out with plus signs on ${name}`, () => {
      stubNavigator(nav);
      expect(formatShortcut(["Mod", "Enter"])).toBe("Ctrl+Enter");
      expect(formatShortcut(["Mod", "B"])).toBe("Ctrl+B");
      expect(formatShortcut(["Mod", "Shift", "S"])).toBe("Ctrl+Shift+S");
      expect(formatShortcut(["Mod", "Alt", "2"])).toBe("Ctrl+Alt+2");
      expect(shortcutKeys(["Mod", "Enter"])).toEqual(["Ctrl", "Enter"]);
      expect(ariaShortcut(["Mod", "Enter"])).toBe("Control+Enter");
      expect(ariaShortcut(["Mod", "Alt", "2"])).toBe("Control+Alt+2");
      expect(isModOnly({ metaKey: false, ctrlKey: true, altKey: false, shiftKey: false })).toBe(true);
      expect(isModOnly({ metaKey: true, ctrlKey: false, altKey: false, shiftKey: false })).toBe(false);
      expect(isModOnly({ metaKey: false, ctrlKey: true, altKey: false, shiftKey: true })).toBe(false);
    });
  }
});

it("leaves single keys alone", () => {
  stubNavigator({ userAgentData: { platform: "Windows" } });
  expect(formatShortcut(["/"])).toBe("/");
});
