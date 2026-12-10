import type { UseInfiniteQueryResult } from "@tanstack/react-query";
import type { ListPageData } from "@/api/queries";
import type { ConversationSummary } from "@/api/types";
import { errorMessage } from "@/app/hooks";

/** How current the rows on screen are. Rows stay visible in every case; only the note changes. */
export type Freshness =
  | { kind: "live" }
  | { kind: "offline"; at: number }
  | { kind: "failed"; at: number; message: string };

export type ListState =
  | { phase: "loading" }
  | { phase: "error"; message: string; offline: boolean }
  | {
      phase: "ready";
      items: ConversationSummary[];
      hasMore: boolean;
      more: { phase: "idle" } | { phase: "loading" } | { phase: "error"; message: string };
      freshness: Freshness;
      /** Showing the previous search's rows while the new search loads. */
      placeholder: boolean;
    };

export const OFFLINE_MESSAGE = "Conversations load once you’re back online.";

/** What the list pane shows for the list query, the browser's online state included. */
export function listState(q: UseInfiniteQueryResult<ListPageData>, online: boolean): ListState {
  if (!q.data) {
    if (q.isError) return { phase: "error", message: errorMessage(q.error), offline: false };
    if (!online && q.fetchStatus === "paused") return { phase: "error", message: OFFLINE_MESSAGE, offline: true };
    return { phase: "loading" };
  }
  const more = q.isFetchingNextPage
    ? ({ phase: "loading" } as const)
    : q.isFetchNextPageError
      ? ({ phase: "error", message: errorMessage(q.error) } as const)
      : ({ phase: "idle" } as const);
  const freshness: Freshness = !online
    ? { kind: "offline", at: q.dataUpdatedAt }
    : q.isRefetchError
      ? { kind: "failed", at: q.dataUpdatedAt, message: errorMessage(q.error) }
      : { kind: "live" };
  return { phase: "ready", items: q.data.items, hasMore: q.hasNextPage, more, freshness, placeholder: q.isPlaceholderData };
}

/** "3:04 PM", for "showing what was loaded at …". */
export function clock(at: number): string {
  return new Date(at).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" });
}
