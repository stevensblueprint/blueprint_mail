/**
 * Keyboard shortcut labels that match the platform. "Mod" is Command on Apple devices and Control
 * everywhere else, the same rule the editor (TipTap) and the composer use to handle the keys.
 *
 *   formatShortcut(["Mod", "Shift", "S"])  "⇧⌘S" on Apple, "Ctrl+Shift+S" elsewhere
 *   shortcutKeys(["Mod", "Enter"])         ["⌘", "↩"] on Apple, ["Ctrl", "Enter"] elsewhere (one keycap each)
 *   ariaShortcut(["Mod", "Enter"])         "Meta+Enter" on Apple, "Control+Enter" elsewhere
 */

export type ShortcutKey = "Mod" | "Ctrl" | "Alt" | "Shift" | "Enter" | (string & {});

type NavigatorWithUAData = Navigator & { userAgentData?: { platform?: string } };

const APPLE = /mac|iphone|ipad|ipod|ios/i;

/** True on macOS, iOS and iPadOS. Safe to call without a browser (returns false). */
export function isApplePlatform(): boolean {
  try {
    if (typeof navigator === "undefined") return false;
    const nav = navigator as NavigatorWithUAData;
    const hint = nav.userAgentData?.platform;
    if (hint) return APPLE.test(hint);
    if (nav.platform) return APPLE.test(nav.platform);
    return /Mac OS X|iPhone|iPad|iPod/.test(nav.userAgent ?? "");
  } catch {
    return false;
  }
}

type Parsed = { ctrl: boolean; alt: boolean; shift: boolean; meta: boolean; key?: string };

function parse(keys: readonly ShortcutKey[], apple: boolean): Parsed {
  const out: Parsed = { ctrl: false, alt: false, shift: false, meta: false };
  for (const k of keys) {
    if (k === "Mod") {
      if (apple) out.meta = true;
      else out.ctrl = true;
    } else if (k === "Ctrl") out.ctrl = true;
    else if (k === "Alt") out.alt = true;
    else if (k === "Shift") out.shift = true;
    else out.key = k.length === 1 ? k.toUpperCase() : k;
  }
  return out;
}

const APPLE_KEYS: Record<string, string> = { Enter: "↩" };

/** One label per key, in the platform's order: ⌃⌥⇧⌘ on Apple, Ctrl Alt Shift elsewhere. */
export function shortcutKeys(keys: readonly ShortcutKey[], apple = isApplePlatform()): string[] {
  const p = parse(keys, apple);
  const key = p.key === undefined ? [] : [apple ? (APPLE_KEYS[p.key] ?? p.key) : p.key];
  if (apple) {
    return [...(p.ctrl ? ["⌃"] : []), ...(p.alt ? ["⌥"] : []), ...(p.shift ? ["⇧"] : []), ...(p.meta ? ["⌘"] : []), ...key];
  }
  return [...(p.ctrl ? ["Ctrl"] : []), ...(p.alt ? ["Alt"] : []), ...(p.shift ? ["Shift"] : []), ...(p.meta ? ["Meta"] : []), ...key];
}

/** The shortcut as text: "⇧⌘S" on Apple, "Ctrl+Shift+S" elsewhere. */
export function formatShortcut(keys: readonly ShortcutKey[], apple = isApplePlatform()): string {
  return shortcutKeys(keys, apple).join(apple ? "" : "+");
}

/** The value for aria-keyshortcuts: "Meta+Enter" on Apple, "Control+Enter" elsewhere. */
export function ariaShortcut(keys: readonly ShortcutKey[], apple = isApplePlatform()): string {
  const p = parse(keys, apple);
  return [...(p.ctrl ? ["Control"] : []), ...(p.alt ? ["Alt"] : []), ...(p.shift ? ["Shift"] : []), ...(p.meta ? ["Meta"] : []), ...(p.key ? [p.key] : [])].join("+");
}

/** True when the event's modifiers are exactly Mod (Command on Apple, Control elsewhere), with no Alt or Shift. */
export function isModOnly(e: { metaKey: boolean; ctrlKey: boolean; altKey: boolean; shiftKey: boolean }, apple = isApplePlatform()): boolean {
  if (e.altKey || e.shiftKey) return false;
  return apple ? e.metaKey && !e.ctrlKey : e.ctrlKey && !e.metaKey;
}
