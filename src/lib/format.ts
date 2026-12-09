import type { Address, ConversationStatus } from "@/api/types";

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

/** Compact age for list rows and activity: "now", "12m", "3h", "4d", then "Mar 2". */
export function age(iso: string, now: number = Date.now()): string {
  const diff = Math.max(0, now - Date.parse(iso));
  if (diff < MINUTE) return "now";
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)}m`;
  if (diff < DAY) return `${Math.floor(diff / HOUR)}h`;
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)}d`;
  const d = new Date(iso);
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}

/** Days a conversation stays in Trash before it is deleted for good (the API's rule). */
export const TRASH_DAYS = 30;

/**
 * The day a conversation moved to Trash at `trashedAt` is deleted for good: "Jan 8". The API purges
 * once a day at 08:00 UTC, so it goes in the first run after TRASH_DAYS have passed.
 */
export function purgeDate(trashedAt: string, now: number = Date.now()): string {
  const due = Date.parse(trashedAt) + TRASH_DAYS * DAY;
  const run = new Date(due);
  run.setUTCHours(8, 0, 0, 0);
  if (run.getTime() < due) run.setUTCDate(run.getUTCDate() + 1);
  const sameYear = run.getFullYear() === new Date(now).getFullYear();
  return run.toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}

/** Message header time: "Dec 8, 2:14 PM". */
export function messageTime(iso: string): string {
  return new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
}

/** Activity time: the clock time today ("11:13 PM"), else the date ("Dec 8"). */
export function shortTime(iso: string, now: number = Date.now()): string {
  const d = new Date(iso);
  if (dayBucket(iso, now) === "today") return d.toLocaleTimeString("en-US", { hour: "numeric", minute: "2-digit" });
  const sameYear = d.getFullYear() === new Date(now).getFullYear();
  return d.toLocaleDateString("en-US", sameYear ? { month: "short", day: "numeric" } : { month: "short", day: "numeric", year: "numeric" });
}

export function displayName(a: Address): string {
  return a.name?.trim() || a.address;
}

const SUFFIX = /^(jr|sr|i{2,3}|iv|phd|md)\.?$/i;
const LETTER = /^[\p{L}\p{N}]/u;

/** User-perceived characters, so an accent or a combined emoji is never cut in half. */
function graphemes(text: string): string[] {
  if (typeof Intl !== "undefined" && "Segmenter" in Intl) {
    return [...new Intl.Segmenter(undefined, { granularity: "grapheme" }).segment(text)].map((s) => s.segment);
  }
  return Array.from(text);
}

/**
 * Two initials: first and last word of the name (or the address before @). Skips emoji and
 * symbols, and suffixes such as "Jr" or "III". "?" when nothing usable is left.
 */
export function initials(a: Address): string {
  for (const source of [a.name ?? "", a.address.split("@")[0] ?? ""]) {
    const words = source.split(/[\s._+-]+/).filter((w) => LETTER.test(w) && !SUFFIX.test(w));
    if (words.length === 0) continue;
    const first = graphemes(words[0]!);
    const letters = words.length > 1 ? first[0]! + graphemes(words[words.length - 1]!)[0]! : first.slice(0, 2).join("");
    return letters.toUpperCase();
  }
  return "?";
}

/** 32-bit FNV-1a over the string's code points: a small, stable spread for picking a colour. */
function fnv1a(seed: string): number {
  let h = 2166136261;
  for (const ch of seed) {
    h ^= ch.codePointAt(0)!;
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

/** Number of avatar tints in tokens.css (--bp-tint-1 to --bp-tint-8). */
export const AVATAR_TINTS = 8;

/** Stable tint (1 to 8) per address, ignoring case, so a person keeps the same avatar colour everywhere. */
export function avatarTint(address: string): number {
  return (fnv1a(address.trim().toLowerCase()) % AVATAR_TINTS) + 1;
}

/** Local parts that belong to a service or a team rather than a person. */
const ROLE_ADDRESS = /^(no-?reply|do-?not-?reply|notifications?|alerts?|info|hello|hi|support|help|team|contact|admin|billing|accounts?|news(letter)?|updates|mailer-daemon|postmaster|bounces?|receipts?|orders?|sales|office|events?)([._+-].*)?$/i;

/**
 * True when an address is an organisation's rather than a person's: it has no display name, or
 * its local part is a role such as no-reply@ or support@. Organisations get a square avatar.
 */
export function isOrganisation(a: Address): boolean {
  if (!a.name?.trim()) return true;
  return ROLE_ADDRESS.test(a.address.split("@")[0] ?? "");
}

export type DayBucket = "today" | "yesterday" | "earlier";

export const DAY_LABEL: Record<DayBucket, string> = { today: "Today", yesterday: "Yesterday", earlier: "Earlier" };

/** Which list section a timestamp falls in, by the calendar day in the viewer's local time zone. */
export function dayBucket(iso: string, now: number = Date.now()): DayBucket {
  const t = Date.parse(iso);
  if (Number.isNaN(t)) return "earlier";
  const n = new Date(now);
  const today = new Date(n.getFullYear(), n.getMonth(), n.getDate()).getTime();
  if (t >= today) return "today";
  const yesterday = new Date(n.getFullYear(), n.getMonth(), n.getDate() - 1).getTime();
  return t >= yesterday ? "yesterday" : "earlier";
}

/**
 * Splits a list into Today, Yesterday and Earlier, in that order, keeping each item's place within
 * its section. Empty sections are left out.
 */
export function groupByDay<T>(items: T[], at: (item: T) => string, now: number = Date.now()): { bucket: DayBucket; items: T[] }[] {
  const order: DayBucket[] = ["today", "yesterday", "earlier"];
  const sections = new Map<DayBucket, T[]>(order.map((b) => [b, []]));
  for (const item of items) sections.get(dayBucket(at(item), now))!.push(item);
  return order.filter((b) => sections.get(b)!.length).map((b) => ({ bucket: b, items: sections.get(b)! }));
}

/** Show the address domain after a display name. */
export function domainOf(address: string): string {
  return address.split("@")[1] ?? "";
}

const MAILBOX_COLORS = new Set(["hello", "npo", "sponsor", "design"]);
export function mailboxColor(mailboxId: string): string {
  return MAILBOX_COLORS.has(mailboxId) ? `var(--bp-mb-${mailboxId})` : "var(--bp-mb-other)";
}

export const STATUS_LABEL: Record<ConversationStatus, string> = {
  needs_response: "Needs response",
  waiting: "Waiting",
  resolved: "Resolved",
};

const PLURAL_RULES = new Intl.PluralRules("en-US");

/**
 * The English form for a count: pluralForm(1, "needs", "need") is "needs". A count shown as text,
 * such as "100+" from a partial tally, always takes the plural.
 */
export function pluralForm(count: number | string, one: string, other: string): string {
  return typeof count === "number" && PLURAL_RULES.select(count) === "one" ? one : other;
}

/** A count as shown: "55", or "55+" when it is a lower bound (a tally that stopped short). */
export function countText(count: number, atLeast = false): string {
  return atLeast ? `${count}+` : `${count}`;
}

/** The same count for a screen reader: "55", or "at least 55" when it is a lower bound. */
export function spokenCount(count: number, atLeast = false): string {
  return atLeast ? `at least ${count}` : `${count}`;
}

/** The count and its noun: plural(1, "conversation", "conversations") is "1 conversation". */
export function plural(count: number | string, one: string, other: string): string {
  return `${count} ${pluralForm(count, one, other)}`;
}

/** "a", "a and b", "a, b and c": the house style has no comma before "and". */
export function listText(items: string[]): string {
  return items.length > 1 ? `${items.slice(0, -1).join(", ")} and ${items.at(-1)}` : (items[0] ?? "");
}
