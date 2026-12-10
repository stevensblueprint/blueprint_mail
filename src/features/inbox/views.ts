import type { ConversationView, MailboxSummary } from "@/api/types";
import type { Tally } from "@/app/counts";

export const VIEWS: { value: ConversationView; label: string }[] = [
  { value: "all", label: "All" },
  { value: "unread", label: "Unread" },
  { value: "needs_response", label: "Needs response" },
  { value: "sent", label: "Sent" },
  { value: "resolved", label: "Resolved" },
  { value: "trash", label: "Trash" },
];

/**
 * The list's filter tabs: every view but Trash, which is a place of its own in the sidebar. All five
 * fit the desktop list pane with "100+" counts (e2e/stress.spec.ts).
 */
export const INBOX_VIEWS = VIEWS.filter((v) => v.value !== "trash");

export function parseView(value: string | null): ConversationView {
  return VIEWS.find((v) => v.value === value)?.value ?? "all";
}

/**
 * The count shown beside a view, where one is known from the counts request. When `t.truncated`
 * it is a lower bound: show it with countText and spokenCount (src/lib/format.ts).
 */
export function viewCount(view: ConversationView, t: Tally | undefined): number | undefined {
  if (!t) return undefined;
  if (view === "unread") return t.unread;
  if (view === "needs_response") return t.needsResponse;
  return undefined;
}

/** "all" or a mailbox id. */
export type Scope = string;

export function scopeName(scope: Scope, mailboxes: MailboxSummary[]): string {
  if (scope === "all") return "All mailboxes";
  return mailboxes.find((m) => m.id === scope)?.address ?? scope;
}

/** The domain most mailboxes share (sitblueprint.com), when at least two share one. */
export function primaryDomain(mailboxes: MailboxSummary[]): string | undefined {
  const tally = new Map<string, number>();
  for (const m of mailboxes) {
    const d = m.address.split("@")[1];
    if (d) tally.set(d, (tally.get(d) ?? 0) + 1);
  }
  let best: string | undefined;
  for (const [d, n] of tally) if (n >= 2 && (!best || n > (tally.get(best) ?? 0))) best = d;
  return best;
}

/** "hello" for hello@{primary domain}; the full address otherwise. */
export function shortName(address: string, primary: string | undefined): { local: string; domain?: string } {
  const at = address.lastIndexOf("@");
  if (primary && at > 0 && address.slice(at + 1) === primary) return { local: address.slice(0, at), domain: address.slice(at) };
  return { local: address };
}

/** Query string for the list: scope (when it differs from the path), view and search. */
export function listQuery(opts: { scope?: Scope; view: ConversationView; q: string }): string {
  const p = new URLSearchParams();
  if (opts.scope) p.set("scope", opts.scope);
  if (opts.view !== "all") p.set("view", opts.view);
  if (opts.q.trim()) p.set("q", opts.q.trim());
  const s = p.toString();
  return s ? `?${s}` : "";
}
