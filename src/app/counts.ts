import type { ConversationSummary } from "@/api/types";

export interface Tally {
  total: number;
  unread: number;
  needsResponse: number;
  /** The counts stopped short of every conversation (Counts.truncated), so each figure is a lower bound. */
  truncated: boolean;
}

export interface Counts {
  all: Tally;
  byMailbox: Record<string, Tally>;
  /** True when more conversations exist than the counts were taken from (COUNTS_LIMIT in src/api/queries.ts). */
  truncated: boolean;
}

export const emptyTally = (truncated: boolean): Tally => ({ total: 0, unread: 0, needsResponse: 0, truncated });

/** Counts by mailbox from `conversations`; `truncated` says more conversations exist than these. */
export function tally(conversations: ConversationSummary[], truncated = false): Counts {
  const empty = () => emptyTally(truncated);
  const all = empty();
  const byMailbox: Record<string, Tally> = {};
  for (const c of conversations) {
    // A row moved to Trash stays in a cached sample until it refetches; it counts nowhere.
    if (c.trashedAt) continue;
    const box = (byMailbox[c.mailboxId] ??= empty());
    for (const t of [all, box]) {
      t.total += 1;
      if (c.unread) t.unread += 1;
      if (c.status === "needs_response") t.needsResponse += 1;
    }
  }
  return { all, byMailbox, truncated };
}
