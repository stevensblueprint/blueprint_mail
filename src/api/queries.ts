import { infiniteQueryOptions, queryOptions, type InfiniteData } from "@tanstack/react-query";
import { tally, type Counts } from "@/app/counts";
import { ApiFailure, api } from "./client";
import type { ConversationSummary, ConversationView, ListConversationsResponse } from "./types";

/**
 * Every server read goes through these factories, so a key and its fetch are defined once.
 * Mail lives only in the in-memory query cache: nothing here is persisted to storage.
 */

/** List and open conversation refresh this often while the tab is visible (paused when hidden). */
export const POLL_MS = 45_000;
/** Sidebar counts refresh a little less often. */
export const COUNTS_POLL_MS = 60_000;
export const PAGE_SIZE = 30;
/** Counts come from the first this-many conversations (see counts.ts). */
export const COUNTS_LIMIT = 100;

export interface ListFilter {
  /** Undefined for all mailboxes. */
  mailboxId?: string;
  view: ConversationView;
  q: string;
}

export const keys = {
  me: ["me"] as const,
  team: ["team"] as const,
  /** Prefix of every conversation read: lists, counts and details. */
  conversations: ["conversations"] as const,
  lists: ["conversations", "list"] as const,
  list: (f: ListFilter) => ["conversations", "list", { mailboxId: f.mailboxId ?? null, view: f.view, q: f.q }] as const,
  counts: ["conversations", "counts"] as const,
  detail: (mailboxId: string, id: string) => ["conversations", "detail", mailboxId, id] as const,
  /**
   * The older messages a member loaded in a long conversation (see older.ts). Written by the
   * loader, never fetched or refetched on its own, so polls and invalidations leave it alone.
   */
  older: (mailboxId: string, id: string) => ["conversations", "older", mailboxId, id] as const,
  /**
   * One page of older messages while it loads. Outside the "conversations" prefix on purpose: a
   * status change cancels every conversation read in flight, and it shouldn't cancel this one.
   */
  messagePage: (mailboxId: string, id: string, before: string) => ["messagePage", mailboxId, id, before] as const,
  ses: (mailboxId: string, sesMessageId: string) => ["ses", mailboxId, sesMessageId] as const,
  signatures: ["signatures"] as const,
  templates: ["templates"] as const,
};

/** 4xx answers are final; network failures and 5xx get two more tries. */
export function retryTransient(failureCount: number, err: unknown): boolean {
  if (err instanceof ApiFailure && err.status < 500) return false;
  return failureCount < 2;
}

/**
 * Photo links stop working after about an hour, so the member and the team are fetched again well
 * before that (and when a photo fails to load: see useTeam).
 */
export const PHOTO_REFRESH_MS = 40 * 60_000;

export const meQuery = () =>
  queryOptions({
    queryKey: keys.me,
    queryFn: ({ signal }) => api.me(signal),
    staleTime: 5 * 60_000,
    refetchInterval: PHOTO_REFRESH_MS,
  });

/** Everyone with a profile, for names and photos beside the mail they sent. */
export const teamQuery = () =>
  queryOptions({
    queryKey: keys.team,
    queryFn: ({ signal }) => api.team(signal),
    staleTime: 10 * 60_000,
    refetchInterval: PHOTO_REFRESH_MS,
  });

const rowKey = (c: Pick<ConversationSummary, "mailboxId" | "id">) => `${c.mailboxId}/${c.id}`;

export interface ListPageData {
  items: ConversationSummary[];
}

/**
 * Pages flattened in order; a row that moved between pages while paging shows once (first place wins).
 * A row moved to Trash, or restored from it, since the page loaded shows only where it now belongs
 * (`trash`: the Trash view), so it leaves at once instead of after the refetch.
 */
export function flattenPages(data: InfiniteData<ListConversationsResponse, string | undefined>, trash = false): ListPageData {
  const seen = new Set<string>();
  const items: ConversationSummary[] = [];
  for (const page of data.pages) {
    for (const c of page.conversations) {
      const k = rowKey(c);
      if (seen.has(k) || Boolean(c.trashedAt) !== trash) continue;
      seen.add(k);
      items.push(c);
    }
  }
  return { items };
}

const flattenTrash = (data: InfiniteData<ListConversationsResponse, string | undefined>) => flattenPages(data, true);

export const conversationListQuery = (f: ListFilter) =>
  infiniteQueryOptions({
    queryKey: keys.list(f),
    queryFn: ({ signal, pageParam }) =>
      api.conversations({ mailboxId: f.mailboxId, view: f.view, q: f.q || undefined, limit: PAGE_SIZE, cursor: pageParam }, signal),
    initialPageParam: undefined as string | undefined,
    getNextPageParam: (last) => last.nextCursor,
    select: f.view === "trash" ? flattenTrash : flattenPages,
    staleTime: 15_000,
    refetchInterval: POLL_MS,
  });

export const conversationQuery = (mailboxId: string, id: string) =>
  queryOptions({
    queryKey: keys.detail(mailboxId, id),
    queryFn: ({ signal }) => api.conversation(mailboxId, id, signal),
    staleTime: 15_000,
    refetchInterval: POLL_MS,
  });

/** One page of older messages. Kept only while it loads: older.ts holds what was loaded. */
export const messagePageQuery = (mailboxId: string, id: string, before: string) =>
  queryOptions({
    queryKey: keys.messagePage(mailboxId, id, before),
    queryFn: ({ signal }) => api.messagePage(mailboxId, id, before, signal),
    staleTime: 0,
    gcTime: 0,
  });

function toCounts(res: ListConversationsResponse): Counts {
  return tally(res.conversations, Boolean(res.nextCursor));
}

/** shortcut: sidebar counts sample the first 100 conversations. Add a counts endpoint when a mailbox regularly exceeds that sample. */
export const countsQuery = () =>
  queryOptions({
    queryKey: keys.counts,
    queryFn: ({ signal }) => api.conversations({ view: "all", limit: COUNTS_LIMIT }, signal),
    select: toCounts,
    staleTime: 15_000,
    refetchInterval: COUNTS_POLL_MS,
  });

/**
 * Other conversations with one address, newest first. Reads the same sample as the counts
 * (same key and fetch), so the details panel adds no request of its own.
 */
export const contactHistoryQuery = (address: string, exceptId: string) =>
  queryOptions({
    ...countsQuery(),
    select: (res: ListConversationsResponse): ConversationSummary[] => {
      const who = address.trim().toLowerCase();
      return res.conversations
        .filter((c) => c.id !== exceptId && !c.trashedAt && c.participants.some((p) => p.address.trim().toLowerCase() === who))
        .toSorted((a, b) => Date.parse(b.lastActivityAt) - Date.parse(a.lastActivityAt));
    },
  });

/** Where a Discord "Open email" link points. 404 means "not processed yet": not retried. */
export const sesLocationQuery = (mailboxId: string, sesMessageId: string) =>
  queryOptions({
    queryKey: keys.ses(mailboxId, sesMessageId),
    queryFn: ({ signal }) => api.sesLocation(mailboxId, sesMessageId, signal),
    staleTime: Infinity,
    gcTime: 0,
  });

export const signaturesQuery = () =>
  queryOptions({
    queryKey: keys.signatures,
    queryFn: ({ signal }) => api.signatures(signal),
    staleTime: 60_000,
  });

export const templatesQuery = () =>
  queryOptions({
    queryKey: keys.templates,
    queryFn: ({ signal }) => api.templates(signal),
    staleTime: 60_000,
  });
