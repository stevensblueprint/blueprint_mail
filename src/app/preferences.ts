import { useCallback, useState } from "react";

/**
 * Per-browser display preferences. Storage can be missing or throw (private windows,
 * blocked site data); every read and write is guarded and the defaults always work.
 */
export type SidebarStyle = "list" | "switcher";

export interface Preferences {
  sidebar: SidebarStyle;
  /** The user's own choice; below 1280px the rail is icon-only regardless. */
  railCollapsed: boolean;
  /** Group conversations into Open and Resolved sections. */
  grouped: boolean;
}

const KEY = "blueprint-mail:prefs";
const DEFAULTS: Preferences = { sidebar: "list", railCollapsed: false, grouped: false };

export const SIDEBAR_STYLES: { value: SidebarStyle; label: string }[] = [
  { value: "list", label: "Mailbox list" },
  { value: "switcher", label: "Mailbox menu" },
];

export function parseSidebarStyle(value: unknown): SidebarStyle | undefined {
  return value === "list" || value === "switcher" ? value : undefined;
}

/** Keeps each stored field only when it has the expected type; anything else uses the default. */
function read(): Preferences {
  let raw: string | null = null;
  try {
    raw = window.localStorage.getItem(KEY);
  } catch {
    return DEFAULTS;
  }
  if (!raw) return DEFAULTS;
  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    return DEFAULTS;
  }
  if (typeof parsed !== "object" || parsed === null) return DEFAULTS;
  const p = parsed as Record<string, unknown>;
  return {
    sidebar: parseSidebarStyle(p.sidebar) ?? DEFAULTS.sidebar,
    railCollapsed: typeof p.railCollapsed === "boolean" ? p.railCollapsed : DEFAULTS.railCollapsed,
    grouped: typeof p.grouped === "boolean" ? p.grouped : DEFAULTS.grouped,
  };
}

function write(prefs: Preferences): void {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(prefs));
  } catch {
    // Storage unavailable: the choice lasts for this page load only.
  }
}

export function usePreferences(): [Preferences, (patch: Partial<Preferences>) => void] {
  const [prefs, setPrefs] = useState<Preferences>(read);
  const update = useCallback((patch: Partial<Preferences>) => {
    setPrefs((current) => {
      const next = { ...current, ...patch };
      write(next);
      return next;
    });
  }, []);
  return [prefs, update];
}
