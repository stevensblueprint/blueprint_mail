import { useEffect, useId, useRef, useState, type ReactNode } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, ChevronLeft } from "lucide-react";
import { applySummary, updateConversation } from "@/api/cache";
import { ApiFailure, api } from "@/api/client";
import { conversationQuery, keys } from "@/api/queries";
import type { ConversationDetail, ConversationStatus, ConversationSummary, MailboxSummary, Me } from "@/api/types";
import { Button, EmptyState, IconButton, StatusGlyph } from "@/design";
import { errorMessage } from "@/app/hooks";
import { useOnline } from "@/app/online";
import type { MailShellSlots } from "@/app/slots";
import { DetailsPanel } from "@/features/thread/DetailsPanel";
import { ThreadView } from "@/features/thread/ThreadView";
import { STATUS_LABEL } from "@/lib/format";
import { clock } from "./listState";

const STATUSES: ConversationStatus[] = ["needs_response", "waiting", "resolved"];

function isConversationSummary(value: unknown): value is ConversationSummary {
  return typeof value === "object" && value !== null && "mailboxId" in value && "status" in value && "version" in value;
}

/** What to say after a 409: who changed what, using the refreshed history when it explains it. */
export function conflictMessage(before: ConversationStatus, latest?: ConversationSummary, fresh?: ConversationDetail): string {
  const now = fresh?.status ?? latest?.status;
  if (now && now !== before) {
    const last = fresh?.history.filter((h) => h.action === "status_changed").at(-1);
    const who = last ? last.actor.name : "Someone else";
    return `${who} already changed this to ${STATUS_LABEL[now]}, so your change wasn’t saved.`;
  }
  return "This conversation changed while you had it open, so your status change wasn’t saved. Check the latest messages, then try again.";
}

interface StatusChange {
  status: ConversationStatus;
  /** The version and status the member was looking at when they chose. */
  expectedVersion: number;
  before: ConversationStatus;
}

/**
 * Changing a conversation's status: the new status shows at once everywhere it is cached, and is
 * rolled back if the API refuses (409: someone changed it first) or the request fails. The rollback
 * touches only this conversation's status, and only where the optimistic value is still showing:
 * anything newer (another conversation's change, a fresher copy of this one) stays.
 */
export function useStatusChange(mailboxId: string, conversationId: string) {
  const qc = useQueryClient();
  const [notice, setNotice] = useState<string>();
  const [announce, setAnnounce] = useState("");
  const target = { mailboxId, id: conversationId };
  const mutation = useMutation({
    mutationFn: (v: StatusChange) => api.setStatus(mailboxId, conversationId, { expectedVersion: v.expectedVersion, status: v.status }),
    onMutate: async (v) => {
      setNotice(undefined);
      // A poll landing now would briefly undo the optimistic status.
      await qc.cancelQueries({ queryKey: keys.conversations });
      updateConversation(qc, target, (c) => ({ ...c, status: v.status }));
    },
    onSuccess: (summary) => {
      applySummary(qc, summary);
      setAnnounce(`Status changed to ${STATUS_LABEL[summary.status]}.`);
    },
    onError: async (err, v) => {
      updateConversation(qc, target, (c) => (c.version === v.expectedVersion && c.status === v.status ? { ...c, status: v.before } : c));
      if (err instanceof ApiFailure && err.code === "conflict") {
        const latest = isConversationSummary(err.current) ? err.current : undefined;
        if (latest) applySummary(qc, latest);
        const fresh = await qc.fetchQuery({ ...conversationQuery(mailboxId, conversationId), staleTime: 0 }).catch(() => undefined);
        setNotice(conflictMessage(v.before, latest, fresh));
      } else {
        setNotice(`Couldn’t change the status. ${errorMessage(err)}`);
      }
    },
    // Lists move the row between views, counts change, and the thread gets the new history line.
    onSettled: () => qc.invalidateQueries({ queryKey: keys.conversations }),
  });
  const change = (c: ConversationDetail, status: ConversationStatus) => {
    if (mutation.isPending || c.status === status) return;
    mutation.mutate({ status, expectedVersion: c.version, before: c.status });
  };
  return { change, busy: mutation.isPending, notice, announce, clearNotice: () => setNotice(undefined) };
}

/**
 * Moving a conversation to Trash and back. The API's answer updates every cached copy; the lists
 * then refetch, so the row leaves (or rejoins) its views. The thread stays open, with a way back.
 */
export function useTrash(mailboxId: string, conversationId: string) {
  const qc = useQueryClient();
  const [notice, setNotice] = useState<string>();
  const [announce, setAnnounce] = useState("");
  const mutation = useMutation({
    mutationFn: (v: { restore: boolean; expectedVersion: number }) =>
      (v.restore ? api.restore : api.trash)(mailboxId, conversationId, { expectedVersion: v.expectedVersion }),
    onMutate: async () => {
      setNotice(undefined);
      // A poll that lands while this runs would show the old state over the new one.
      await qc.cancelQueries({ queryKey: keys.conversations });
    },
    onSuccess: (summary) => {
      applySummary(qc, summary);
      setAnnounce(summary.trashedAt ? "Moved to Trash." : "Restored from Trash.");
    },
    onError: (err, v) => {
      if (err instanceof ApiFailure && err.code === "conflict") {
        const latest = isConversationSummary(err.current) ? err.current : undefined;
        if (latest) applySummary(qc, latest);
        setNotice(trashConflictMessage(v.restore, latest));
      } else {
        setNotice(`Couldn’t ${v.restore ? "restore this conversation" : "move this to Trash"}. ${errorMessage(err)}`);
      }
    },
    onSettled: () => qc.invalidateQueries({ queryKey: keys.conversations }),
  });
  const run = (c: ConversationDetail, restore: boolean) => {
    if (mutation.isPending || Boolean(c.trashedAt) !== restore) return;
    mutation.mutate({ restore, expectedVersion: c.version });
  };
  return {
    trash: (c: ConversationDetail) => run(c, false),
    restore: (c: ConversationDetail) => run(c, true),
    busy: mutation.isPending,
    notice,
    announce,
    clearNotice: () => setNotice(undefined),
  };
}

/** A 409 on Trash or Restore: whether someone else already did it, or what to check before trying again. */
export function trashConflictMessage(restore: boolean, latest: ConversationSummary | undefined): string {
  if (latest && Boolean(latest.trashedAt) !== restore) {
    return restore ? "Someone else already restored this conversation." : "Someone else already moved this conversation to Trash.";
  }
  return `This conversation changed while you had it open, so it wasn’t ${restore ? "restored" : "moved to Trash"}. Check the latest messages, then try again.`;
}

export function ThreadPane({
  mailboxId,
  conversationId,
  mailbox,
  query,
  phone,
  detailsOpen,
  onToggleDetails,
  onBack,
  me,
  renderComposer,
  now,
}: {
  mailboxId: string;
  conversationId: string;
  mailbox?: MailboxSummary;
  query?: string;
  phone: boolean;
  detailsOpen: boolean;
  onToggleDetails: () => void;
  onBack: () => void;
  me: Me;
  renderComposer: MailShellSlots["renderReplyComposer"];
  now: number;
}) {
  const q = useQuery(conversationQuery(mailboxId, conversationId));
  const online = useOnline();
  const status = useStatusChange(mailboxId, conversationId);
  const trash = useTrash(mailboxId, conversationId);
  /** Phone only: Details replaces the conversation on screen until Back. */
  const [detailsPage, setDetailsPage] = useState(false);
  const host = useRef<HTMLDivElement>(null);
  const closeDetails = () => {
    setDetailsPage(false);
    requestAnimationFrame(() => host.current?.querySelector<HTMLElement>('button[aria-label="Show details"]')?.focus());
  };

  if (q.isPending && !(q.fetchStatus === "paused" && !online)) {
    return (
      <div className="thread thread-state" aria-busy="true">
        <div className="thread-skeleton" aria-label="Loading conversation" role="status">
          <span className="skeleton" style={{ width: "55%", height: 22 }} />
          <span className="skeleton" style={{ width: "30%" }} />
          <span className="skeleton" style={{ width: "100%", height: 120 }} />
        </div>
      </div>
    );
  }

  if (!q.data) {
    const offline = !online && q.fetchStatus === "paused";
    const notFound = q.error instanceof ApiFailure && q.error.status === 404;
    return (
      <div className="thread thread-state">
        {phone ? (
          <div className="thread-bar">
            <IconButton label="Back to list" onClick={onBack}>
              <ArrowLeft />
            </IconButton>
          </div>
        ) : null}
        <div role="alert">
          <EmptyState
            title={notFound ? "Conversation not found" : offline ? "You’re offline" : "Couldn’t open this conversation"}
            action={
              notFound ? null : (
                <Button onClick={() => void q.refetch()} disabled={q.isFetching && !offline}>
                  Try again
                </Button>
              )
            }
          >
            {notFound
              ? "Check the link, or choose a conversation from the list."
              : offline
                ? "It opens once you’re back online."
                : errorMessage(q.error)}
          </EmptyState>
        </div>
      </div>
    );
  }

  const c = q.data;
  const stale = !online
    ? `You’re offline. Showing this conversation as of ${clock(q.dataUpdatedAt)}.`
    : q.isRefetchError
      ? `Couldn’t refresh. Showing this conversation as of ${clock(q.dataUpdatedAt)}.`
      : undefined;
  const showPage = phone && detailsPage;
  return (
    <>
      <div ref={host} className="thread-host" hidden={showPage}>
        <ThreadView
          conversation={c}
          mailbox={mailbox}
          query={query}
          statusBusy={status.busy}
          statusError={status.notice ?? trash.notice}
          trashBusy={trash.busy}
          onTrash={() => {
            status.clearNotice();
            trash.trash(c);
          }}
          onRestore={() => {
            status.clearNotice();
            trash.restore(c);
          }}
          stale={stale}
          onStatus={(s) => {
            trash.clearNotice();
            status.change(c, s);
          }}
          onBack={onBack}
          detailsOpen={phone ? detailsPage : detailsOpen}
          detailsAsSheet={phone}
          onToggleDetails={phone ? () => setDetailsPage(true) : onToggleDetails}
          composerSlot={renderComposer ? (conv) => renderComposer({ me, conversation: conv, mailbox }) : undefined}
          now={now}
        />
      </div>
      {/* One region each, so a status change announced earlier never hides a later Trash or Restore. */}
      <p className="bp-visually-hidden" role="status">
        {status.announce}
      </p>
      <p className="bp-visually-hidden" role="status">
        {trash.announce}
      </p>
      {showPage ? (
        <DetailsPage onBack={closeDetails}>
          <section className="status-card" aria-labelledby="status-card-title">
            <h3 id="status-card-title">Status</h3>
            <div className="status-card-options" role="group" aria-label="Change status">
              {STATUSES.map((s) => (
                <button
                  key={s}
                  type="button"
                  className="status-option"
                  data-status={s}
                  aria-pressed={c.status === s}
                  disabled={status.busy || Boolean(c.trashedAt)}
                  onClick={() => {
                    trash.clearNotice();
                    status.change(c, s);
                  }}
                >
                  <StatusGlyph status={s} />
                  {STATUS_LABEL[s]}
                </button>
              ))}
            </div>
            {status.notice ? (
              <p className="bp-notice" role="alert">
                {status.notice}
              </p>
            ) : null}
          </section>
          <DetailsPanel conversation={c} mailbox={mailbox} layout="page" onClose={closeDetails} now={now} />
        </DetailsPage>
      ) : null}
    </>
  );
}

/**
 * Details on a phone: a page in place of the conversation, with Back (or Escape) to return. It is
 * part of the app, not a dialog: nothing is dimmed or blocked behind it.
 */
function DetailsPage({ onBack, children }: { onBack: () => void; children: ReactNode }) {
  const titleId = useId();
  const page = useRef<HTMLElement>(null);
  useEffect(() => {
    // Start on the current status, the first thing on the page.
    page.current?.querySelector<HTMLElement>('.status-option[aria-pressed="true"]')?.focus({ preventScroll: true });
  }, []);
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape goes back, as the Back button does; the controls inside handle their own keys
    <section
      ref={page}
      className="details-page"
      aria-labelledby={titleId}
      onKeyDown={(e) => {
        if (e.key !== "Escape" || e.defaultPrevented) return;
        e.preventDefault();
        onBack();
      }}
    >
      <div className="details-page-bar">
        <IconButton label="Back to conversation" onClick={onBack}>
          <ChevronLeft />
        </IconButton>
        <h2 id={titleId}>Details</h2>
      </div>
      <div className="details-page-body">{children}</div>
    </section>
  );
}
