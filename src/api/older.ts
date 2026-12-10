import type { QueryClient } from "@tanstack/react-query";
import { keys, messagePageQuery } from "./queries";
import type { ConversationDetail, MessageView } from "./types";

/**
 * Older messages of a long conversation. The conversation response holds only its newest messages
 * (`olderMessagesCursor` says more exist); a member loads the rest a page at a time. What they
 * loaded is kept under `keys.older`, apart from the conversation itself, so a poll, a status change
 * or a send that refetches the conversation never drops it. It is never fetched on its own.
 */
export interface OlderMessages {
  /** Oldest first. All of them come before `boundaryId`, with nothing missing in between. */
  messages: MessageView[];
  /** Loads the next older page; absent once the first message of the conversation is loaded. */
  cursor?: string;
  /** The oldest message the conversation held when these were loaded: they end right before it. */
  boundaryId: string;
}

export interface ShownMessages {
  /** Oldest first: the loaded older messages, then the conversation's own. */
  messages: MessageView[];
  /** Older messages remain to load. */
  more: boolean;
  /**
   * New messages pushed some out of the conversation's newest page since the older ones loaded, so
   * a few in the middle are missing until `loadOlder` fills them in.
   */
  gap: boolean;
}

/** The server's order: date, then id. */
const orderKey = (m: MessageView) => `${m.date}#${m.id}`;

/** One list, oldest first, each message once. A later list's copy of a message wins. */
export function mergeMessages(...lists: MessageView[][]): MessageView[] {
  const byId = new Map<string, MessageView>();
  for (const list of lists) for (const m of list) byId.set(m.id, m);
  return [...byId.values()].toSorted((a, b) => {
    const x = orderKey(a);
    const y = orderKey(b);
    return x < y ? -1 : x > y ? 1 : 0;
  });
}

/** What the conversation shows, given what was loaded. */
export function shownMessages(c: ConversationDetail, older: OlderMessages | undefined): ShownMessages {
  // No cursor: the conversation response holds every message.
  if (!c.olderMessagesCursor) return { messages: c.messages, more: false, gap: false };
  if (!older?.messages.length) return { messages: c.messages, more: true, gap: false };
  // The conversation still holds the message the loaded ones end before, and every message after it.
  const joined = c.messages.some((m) => m.id === older.boundaryId);
  return { messages: mergeMessages(older.messages, c.messages), more: Boolean(older.cursor), gap: !joined };
}

/** Pages a gap may take before the loaded messages are dropped and loading starts over from the gap. */
const MAX_GAP_PAGES = 10;

/**
 * Loads the next page of older messages into the cache, or, when there is a gap, the messages
 * that fill it. Returns how many messages it added.
 */
export async function loadOlder(qc: QueryClient, c: ConversationDetail): Promise<number> {
  const key = keys.older(c.mailboxId, c.id);
  const older = qc.getQueryData<OlderMessages>(key);
  const boundaryId = c.messages[0]?.id;
  if (!c.olderMessagesCursor || !boundaryId) return 0;
  const page = (before: string) => qc.fetchQuery(messagePageQuery(c.mailboxId, c.id, before));
  const shown = shownMessages(c, older);
  let next: OlderMessages;

  if (!older?.messages.length) {
    const p = await page(c.olderMessagesCursor);
    next = { messages: p.messages, cursor: p.olderMessagesCursor, boundaryId };
  } else if (shown.gap) {
    next = await fillGap(older, c.olderMessagesCursor, boundaryId, page);
  } else {
    if (!older.cursor) return 0;
    const p = await page(older.cursor);
    next = { messages: mergeMessages(p.messages, older.messages), cursor: p.olderMessagesCursor, boundaryId: older.boundaryId };
  }
  qc.setQueryData<OlderMessages>(key, next);
  return Math.max(0, next.messages.length - (older?.messages.length ?? 0));
}

/**
 * Walks back from the conversation's cursor until a page reaches the loaded messages (or the
 * start of the conversation), and joins the two.
 */
async function fillGap(
  older: OlderMessages,
  from: string,
  boundaryId: string,
  page: (before: string) => Promise<{ messages: MessageView[]; olderMessagesCursor?: string }>,
): Promise<OlderMessages> {
  const known = new Set([older.boundaryId, ...older.messages.map((m) => m.id)]);
  const pages: MessageView[][] = [];
  let before = from;
  for (let i = 1; ; i++) {
    const p = await page(before);
    pages.unshift(p.messages);
    if (p.messages.some((m) => known.has(m.id))) {
      return { messages: mergeMessages(older.messages, ...pages), cursor: older.cursor, boundaryId };
    }
    if (!p.olderMessagesCursor) return { messages: mergeMessages(older.messages, ...pages), boundaryId };
    // Too far apart to join: keep what was just loaded and continue from there.
    if (i >= MAX_GAP_PAGES) return { messages: mergeMessages(...pages), cursor: p.olderMessagesCursor, boundaryId };
    before = p.olderMessagesCursor;
  }
}
