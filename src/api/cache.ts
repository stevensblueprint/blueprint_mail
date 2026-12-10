import type { InfiniteData, QueryClient, QueryKey } from "@tanstack/react-query";
import { keys } from "./queries";
import type { ConversationDetail, ConversationSummary, ListConversationsResponse, Me, Profile, SendResponse, TeamMember, Template } from "./types";

/**
 * Keeps every cached copy of a conversation (list pages, counts, the open thread) in step after a
 * read or write, so a row never contradicts the thread beside it.
 */

type ListData = InfiniteData<ListConversationsResponse, string | undefined>;

const same = (a: Pick<ConversationSummary, "mailboxId" | "id">, b: Pick<ConversationSummary, "mailboxId" | "id">) =>
  a.mailboxId === b.mailboxId && a.id === b.id;

/** Only the summary fields, so list rows never carry a thread's messages. */
export function summaryOf(c: ConversationSummary): ConversationSummary {
  return {
    mailboxId: c.mailboxId,
    id: c.id,
    subject: c.subject,
    participants: c.participants,
    snippet: c.snippet,
    lastActivityAt: c.lastActivityAt,
    lastDirection: c.lastDirection,
    messageCount: c.messageCount,
    status: c.status,
    unread: c.unread,
    version: c.version,
    flags: c.flags,
    ...(c.trashedAt ? { trashedAt: c.trashedAt } : {}),
  };
}

/** `fresh` over `c`, where a field `fresh` leaves out (`trashedAt` after a restore) is gone. */
function withSummary<T extends ConversationSummary>(c: T, fresh: ConversationSummary): T {
  const { trashedAt: _replaced, ...rest } = c;
  return { ...rest, ...fresh } as T;
}

function mapRows(
  data: ListConversationsResponse | undefined,
  target: Pick<ConversationSummary, "mailboxId" | "id">,
  update: (c: ConversationSummary) => ConversationSummary,
): ListConversationsResponse | undefined {
  if (!data) return data;
  let changed = false;
  const conversations = data.conversations.map((c) => {
    if (!same(c, target)) return c;
    const next = update(c);
    if (next !== c) changed = true;
    return next;
  });
  return changed ? { ...data, conversations } : data;
}

/**
 * Writes a cached query only when its data really changes, and keeps its fetch time and its
 * "invalidated" mark: a local patch is not a fetch, so a list that must refetch still does.
 */
function patch<T>(qc: QueryClient, queryKey: QueryKey, update: (data: T) => T): void {
  const query = qc.getQueryCache().find({ queryKey, exact: true });
  const prev = query?.state.data as T | undefined;
  if (!query || prev === undefined) return;
  const next = update(prev);
  if (next === prev) return;
  const { dataUpdatedAt, isInvalidated } = query.state;
  qc.setQueryData(queryKey, next, { updatedAt: dataUpdatedAt });
  if (isInvalidated) void qc.invalidateQueries({ queryKey, exact: true, refetchType: "none" });
}

/** Applies `update` to the conversation wherever it is cached. `update` returns `c` itself for no change. */
export function updateConversation(
  qc: QueryClient,
  target: Pick<ConversationSummary, "mailboxId" | "id">,
  update: (c: ConversationSummary) => ConversationSummary,
): void {
  for (const query of qc.getQueryCache().findAll({ queryKey: keys.lists })) {
    patch<ListData>(qc, query.queryKey, (data) => {
      let changed = false;
      const pages = data.pages.map((p) => {
        const next = mapRows(p, target, update) ?? p;
        if (next !== p) changed = true;
        return next;
      });
      return changed ? { ...data, pages } : data;
    });
  }
  patch<ListConversationsResponse>(qc, keys.counts, (data) => mapRows(data, target, update) ?? data);
  patch<ConversationDetail>(qc, keys.detail(target.mailboxId, target.id), (d) => {
    const next = update(d);
    if (next === d) return d;
    const merged = { ...d, ...next };
    // An update that took trashedAt away (a restore) takes it away from the thread too.
    if (!("trashedAt" in next)) delete merged.trashedAt;
    return merged;
  });
}

/** Newer server state for one conversation. Older versions never overwrite newer cached ones. */
export function applySummary(qc: QueryClient, summary: ConversationSummary): void {
  const fresh = summaryOf(summary);
  const text = JSON.stringify(fresh);
  // Same fields in the same order (both from summaryOf), so equal text means nothing changed.
  updateConversation(qc, fresh, (c) => (c.version > fresh.version || JSON.stringify(summaryOf(c)) === text ? c : withSummary(c, fresh)));
}

/** After a reply or new email: the row moves at once, then every conversation read refetches. */
export async function afterSend(qc: QueryClient, result: SendResponse): Promise<void> {
  applySummary(qc, result.conversation);
  await qc.invalidateQueries({ queryKey: keys.conversations });
}

/** After a profile save or photo change: the member's own copy and their entry in the team list. */
export function afterProfile(qc: QueryClient, profile: Profile): void {
  qc.setQueryData<Me>(keys.me, (me) => (me ? { ...me, profile } : me));
  qc.setQueryData<TeamMember[]>(keys.team, (team) => {
    if (!team) return team;
    const member: TeamMember = {
      sub: profile.sub,
      name: profile.name,
      ...(profile.role ? { role: profile.role } : {}),
      ...(profile.photoUrl ? { photoUrl: profile.photoUrl } : {}),
    };
    const others = team.filter((m) => m.sub !== profile.sub);
    return [...others, member].toSorted((a, b) => a.name.localeCompare(b.name));
  });
  void qc.invalidateQueries({ queryKey: keys.team });
}

/** Shows the server's copy of one saved template at once, in name order; the list then refetches. */
export function afterTemplate(qc: QueryClient, template: Template): void {
  qc.setQueryData<Template[]>(keys.templates, (cur) =>
    [...(cur ?? []).filter((t) => t.id !== template.id), template].toSorted((a, b) => a.name.localeCompare(b.name)),
  );
  void qc.invalidateQueries({ queryKey: keys.templates });
}

/** Drops a deleted template from the list; the list then refetches. */
export function afterTemplateDeleted(qc: QueryClient, id: string): void {
  qc.setQueryData<Template[]>(keys.templates, (cur) => cur?.filter((t) => t.id !== id));
  void qc.invalidateQueries({ queryKey: keys.templates });
}
