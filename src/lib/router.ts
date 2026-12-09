import { useCallback, useSyncExternalStore } from "react";

/** The app's routes. Paths are the only source of truth for what is open. */
export type Route =
  | { name: "inbox"; mailboxId?: string; conversationId?: string }
  | { name: "ses"; mailboxId: string; sesMessageId: string }
  | { name: "settings"; section?: string }
  | { name: "callback" }
  | { name: "logout" }
  | { name: "design" }
  | { name: "not_found" };

const ID = "[A-Za-z0-9_.:-]{1,200}";
/** SES message ids: mixed-case letters, digits and hyphens. Same pattern as the API route. */
const SES_ID = "[A-Za-z0-9-]{1,100}";

export function parseRoute(pathname: string): Route {
  const p = pathname.replace(/\/+$/, "") || "/";
  if (p === "/") return { name: "inbox" };
  if (p === "/design") return { name: "design" };
  if (p === "/callback") return { name: "callback" };
  if (p === "/logout") return { name: "logout" };
  if (p === "/settings") return { name: "settings" };
  let m = /^\/settings\/([a-z]{1,40})$/.exec(p);
  if (m) return { name: "settings", section: m[1]! };
  m = new RegExp(`^/m/(${ID})$`).exec(p);
  if (m) return { name: "inbox", mailboxId: decodeURIComponent(m[1]!) };
  m = new RegExp(`^/m/(${ID})/c/(${ID})$`).exec(p);
  if (m) return { name: "inbox", mailboxId: decodeURIComponent(m[1]!), conversationId: decodeURIComponent(m[2]!) };
  m = new RegExp(`^/m/(${ID})/ses/(${SES_ID})$`).exec(p);
  if (m) return { name: "ses", mailboxId: decodeURIComponent(m[1]!), sesMessageId: m[2]! };
  return { name: "not_found" };
}

/** `scope` is the mailbox filter of the list ("all" or an id); `open` is the conversation's own mailbox. */
export function inboxPath(scope: string | undefined, open?: { mailboxId: string; id: string }): string {
  if (open) return `/m/${encodeURIComponent(open.mailboxId)}/c/${encodeURIComponent(open.id)}`;
  return scope && scope !== "all" ? `/m/${encodeURIComponent(scope)}` : "/";
}

export function settingsPath(section: string): string {
  return `/settings/${encodeURIComponent(section)}`;
}

/** What the app stores in history entries it creates. */
export interface HistoryState {
  /** Set on settings pages opened from the inbox: the inbox URL to go back to. */
  returnTo?: string;
}

export function historyState(): HistoryState {
  const s: unknown = window.history.state;
  if (typeof s !== "object" || s === null) return {};
  const returnTo = (s as Record<string, unknown>).returnTo;
  return typeof returnTo === "string" && returnTo.startsWith("/") && !returnTo.startsWith("//") ? { returnTo } : {};
}

function subscribe(cb: () => void): () => void {
  window.addEventListener("popstate", cb);
  return () => window.removeEventListener("popstate", cb);
}

const snapshot = () => window.location.pathname + window.location.search;

export function navigate(to: string, opts?: { replace?: boolean; state?: HistoryState }): void {
  if (to === snapshot() && !opts?.state) return;
  const state = opts?.state ?? null;
  if (opts?.replace) window.history.replaceState(state, "", to);
  else window.history.pushState(state, "", to);
  window.dispatchEvent(new PopStateEvent("popstate"));
}

export function useLocation(): {
  path: string;
  search: URLSearchParams;
  navigate: (to: string, opts?: { replace?: boolean; state?: HistoryState }) => void;
} {
  const current = useSyncExternalStore(subscribe, snapshot);
  const [path, qs = ""] = current.split("?");
  const nav = useCallback((to: string, opts?: { replace?: boolean; state?: HistoryState }) => navigate(to, opts), []);
  return { path: path ?? "/", search: new URLSearchParams(qs), navigate: nav };
}
