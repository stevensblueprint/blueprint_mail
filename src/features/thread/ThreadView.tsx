import { useEffect, useMemo, useRef, useState, type ReactNode, type RefObject } from "react";
import { useMutation, useMutationState } from "@tanstack/react-query";
import { ChevronDown, ChevronLeft, ChevronUp, Download, FileText, ImageOff, Paperclip, PanelRight, ShieldAlert, Trash2 } from "lucide-react";
import { ApiFailure, api } from "@/api/client";
import type { AttachmentMeta, AuditEntry, ConversationDetail, ConversationStatus, MailboxSummary, MessageView } from "@/api/types";
import {
  ActivityStrip,
  Avatar,
  Button,
  EventLine,
  IconButton,
  MenuContent,
  MenuItem,
  MenuRoot,
  MenuTrigger,
  StatusButton,
  StatusGlyph,
} from "@/design";
import { errorMessage } from "@/app/hooks";
import { memberPerson, useTeam } from "@/app/team";
import { downloadHere } from "@/lib/download";
import { age, displayName, messageTime, purgeDate, shortTime, STATUS_LABEL } from "@/lib/format";
import { MessageBody } from "./MessageBody";
import { DetailsPanel } from "./DetailsPanel";
import { ScrollAnchor, useOlderMessages, type OlderState } from "./older";

const STATUSES: ConversationStatus[] = ["needs_response", "waiting", "resolved"];
/** How many of the newest messages open in full. */
const OPEN_RECENT = 3;

/** Who is in the conversation: its correspondents, then the members who replied. */
function people(c: ConversationDetail, messages: MessageView[]): string {
  const names = c.participants.map(displayName);
  for (const m of messages) {
    const who = m.direction === "outbound" ? m.sentBy?.name : undefined;
    if (who && !names.includes(who)) names.push(who);
  }
  return names.join(", ");
}

/**
 * An open conversation: the subject, the mailbox and who is in it, status changes, the messages,
 * then the reply box pinned under them. The details panel opens as a column on the right.
 */
export function ThreadView({
  conversation: c,
  mailbox,
  query,
  statusBusy,
  statusError,
  trashBusy = false,
  onTrash,
  onRestore,
  stale,
  onStatus,
  onBack,
  detailsOpen,
  detailsAsSheet = false,
  onToggleDetails,
  composerSlot,
  now,
}: {
  conversation: ConversationDetail;
  mailbox?: MailboxSummary;
  query?: string;
  statusBusy: boolean;
  statusError?: string;
  trashBusy?: boolean;
  /** Moves the conversation to Trash. No Trash button when absent. */
  onTrash?: () => void;
  /** Brings a trashed conversation back to the inbox. */
  onRestore?: () => void;
  /** The thread could not be refreshed (or the browser is offline): says how old it is. */
  stale?: string;
  onStatus: (status: ConversationStatus) => void;
  onBack: () => void;
  detailsOpen: boolean;
  /** Phone: details open in a sheet owned by the caller, so the panel is not rendered inline. */
  detailsAsSheet?: boolean;
  onToggleDetails: () => void;
  /** Reply composer from the compose feature, pinned under the messages. Nothing renders when absent. */
  composerSlot?: (conversation: ConversationDetail) => ReactNode;
  now: number;
}) {
  const [activityOpen, setActivityOpen] = useState(true);
  const team = useTeam();
  const [expanded, setExpanded] = useState<Set<string>>(() => new Set());
  const older = useOlderMessages(c);
  const messages = older.messages;
  const scroller = useRef<HTMLDivElement>(null);
  // The newest few messages read in full; anything older is one line until opened.
  const recent = useMemo(() => new Set(messages.slice(-OPEN_RECENT).map((m) => m.id)), [messages]);
  // A send that failed or wasn't confirmed shows in place among the messages; status changes show
  // under Activity. While older messages are left out, so are events from before the first one shown.
  const events = useMemo(() => {
    const from = older.more ? messages[0]?.date : undefined;
    return c.history.filter((h) => (h.action === "send_failed" || h.action === "send_unknown") && (!from || h.at >= from));
  }, [c.history, older.more, messages]);
  const timeline = useMemo(() => interleave(messages, events), [messages, events]);
  const timelineKeys = useMemo(() => timeline.map(itemKey), [timeline]);
  const changes = useMemo(() => c.history.filter((h) => h.action === "status_changed").slice(-3), [c.history]);
  const showDetails = detailsOpen && !detailsAsSheet;
  // Trash and Restore each remove the button that was pressed: focus goes to the one that undoes it.
  const trashButton = useRef<HTMLButtonElement>(null);
  const restoreButton = useRef<HTMLButtonElement>(null);
  const focusAfter = useRef<"trash" | "restore">(undefined);
  useEffect(() => {
    const to = focusAfter.current;
    if (trashBusy || !to) return;
    focusAfter.current = undefined;
    if (to === "restore" && c.trashedAt) restoreButton.current?.focus();
    if (to === "trash" && !c.trashedAt) trashButton.current?.focus();
  }, [trashBusy, c.trashedAt]);

  return (
    <div className="thread" data-details={showDetails || undefined}>
      <div className="thread-main">
        <header className="thread-head">
          <span className="thread-back">
            <IconButton label="Back to list" onClick={onBack}>
              <ChevronLeft />
            </IconButton>
          </span>
          <div className="thread-titles">
            <h1 className="thread-subject">{c.subject || "(no subject)"}</h1>
            <p className="thread-meta">
              <span className="thread-meta-box">{mailbox?.address ?? c.mailboxId}</span>
              <span className="thread-meta-sep" aria-hidden="true">
                ·
              </span>
              <span className="thread-meta-people">{people(c, messages)}</span>
            </p>
          </div>
          <span className="thread-actions">
            <MenuRoot>
              <MenuTrigger asChild>
                <StatusButton status={c.status} disabled={statusBusy || Boolean(c.trashedAt)}>
                  <ChevronDown aria-hidden="true" className="bp-status-chevron" />
                </StatusButton>
              </MenuTrigger>
              <MenuContent align="end">
                {STATUSES.map((s) => (
                  <MenuItem key={s} icon={<StatusGlyph status={s} />} disabled={s === c.status} onSelect={() => onStatus(s)}>
                    {STATUS_LABEL[s]}
                  </MenuItem>
                ))}
              </MenuContent>
            </MenuRoot>
            {onTrash && !c.trashedAt ? (
              <IconButton
                ref={trashButton}
                label="Move to Trash"
                onClick={() => {
                  focusAfter.current = "restore";
                  onTrash();
                }}
                disabled={trashBusy}
              >
                <Trash2 />
              </IconButton>
            ) : null}
            {detailsAsSheet ? (
              <IconButton label="Show details" onClick={onToggleDetails}>
                <PanelRight />
              </IconButton>
            ) : (
              <IconButton label={detailsOpen ? "Hide details" : "Show details"} aria-pressed={detailsOpen} onClick={onToggleDetails}>
                <PanelRight />
              </IconButton>
            )}
          </span>
        </header>

        <div className="thread-scroll" ref={scroller}>
          <div className="thread-inner">
            {c.trashedAt ? (
              <p className="bp-notice thread-trashed">
                <Trash2 aria-hidden="true" />
                In Trash. It’s deleted for good on {purgeDate(c.trashedAt, now)} unless someone restores it.
                {onRestore ? (
                  <Button
                    ref={restoreButton}
                    size="sm"
                    onClick={() => {
                      focusAfter.current = "trash";
                      onRestore();
                    }}
                    disabled={trashBusy}
                  >
                    Restore
                  </Button>
                ) : null}
              </p>
            ) : null}
            {statusError ? (
              <p className="bp-notice" role="alert">
                {statusError}
              </p>
            ) : null}
            {stale ? (
              <p className="thread-stale" role="status">
                {stale}
              </p>
            ) : null}
            {c.flags.length ? (
              <p className="bp-notice" data-tone="danger">
                <ShieldAlert aria-hidden="true" />
                {c.flags.includes("spam")
                  ? "Amazon SES flagged this email as likely spam, so its attachments are blocked."
                  : "This sender’s address failed verification (SPF, DKIM or DMARC), so it may be forged. Check it before you reply."}
              </p>
            ) : null}

            {changes.length ? (
              <section className="thread-activity" aria-label="Activity">
                <button type="button" className="thread-activity-toggle" aria-expanded={activityOpen} onClick={() => setActivityOpen((v) => !v)}>
                  <ChevronDown size={14} aria-hidden="true" />
                  Activity
                </button>
                {activityOpen ? (
                  <ActivityStrip
                    entries={changes}
                    now={now}
                    ring={mailbox?.id}
                    photoFor={(sub) => team.member(sub)?.photoUrl}
                    onPhotoError={team.onPhotoError}
                  />
                ) : null}
              </section>
            ) : null}

            {older.paged ? <OlderMessages state={older} firstKey={timelineKeys[0]} scroller={scroller} /> : null}
            <ol className="messages">
              {timeline.map((item) =>
                item.kind === "event" ? (
                  <li key={itemKey(item)} data-key={itemKey(item)} className="messages-event">
                    <EventLine entry={item.entry} />
                  </li>
                ) : (
                  <li key={itemKey(item)} data-key={itemKey(item)}>
                    <Message
                      message={item.message}
                      mailboxId={c.mailboxId}
                      conversationId={c.id}
                      mailbox={mailbox}
                      open={recent.has(item.message.id) || expanded.has(item.message.id) || Boolean(query && matches(item.message, query))}
                      onToggle={() =>
                        setExpanded((s) => {
                          const next = new Set(s);
                          if (next.has(item.message.id)) next.delete(item.message.id);
                          else next.add(item.message.id);
                          return next;
                        })
                      }
                      collapsible={!recent.has(item.message.id)}
                      query={query}
                      now={now}
                      photoUrl={team.member(item.message.sentBy?.sub)?.photoUrl}
                      onPhotoError={team.onPhotoError}
                    />
                  </li>
                ),
              )}
            </ol>
            <ScrollAnchor scroller={scroller} keys={timelineKeys} />
            <p className="bp-visually-hidden" role="status">
              {older.announce}
            </p>
          </div>
        </div>
        {composerSlot ? <div className="thread-composer">{composerSlot(c)}</div> : null}
      </div>
      {showDetails ? <DetailsPanel conversation={c} mailbox={mailbox} onClose={onToggleDetails} now={now} /> : null}
    </div>
  );
}

function matches(m: MessageView, q: string): boolean {
  const n = q.trim().toLowerCase();
  return Boolean(n) && (m.text.toLowerCase().includes(n) || m.subject.toLowerCase().includes(n));
}

type Item = { kind: "message"; at: string; message: MessageView } | { kind: "event"; at: string; entry: AuditEntry };

const itemKey = (item: Item) => (item.kind === "message" ? item.message.id : `e-${item.entry.at}-${item.entry.action}`);

/**
 * Above the messages of a long conversation: loads the older ones a page at a time, says when one
 * failed (with Try again), and marks the start of the conversation once everything is shown. The
 * button stays focusable while it loads, so focus doesn't drop; when it goes, focus moves to the
 * first message.
 */
function OlderMessages({ state, firstKey, scroller }: { state: OlderState; firstKey?: string; scroller: RefObject<HTMLDivElement | null> }) {
  const focusFirst = useRef(false);
  const load = () => {
    if (state.loading) return;
    focusFirst.current = true;
    state.load();
  };
  // Once the start is shown the button is gone: move focus to the first message instead of the page.
  const ref = (el: HTMLParagraphElement | null) => {
    if (!el || !focusFirst.current) return;
    focusFirst.current = false;
    const first = scroller.current?.querySelector<HTMLElement>(`li[data-key="${CSS.escape(firstKey ?? "")}"] :is(button, [tabindex])`);
    if (el.ownerDocument.activeElement === el.ownerDocument.body) first?.focus({ preventScroll: true });
  };

  if (!state.more) {
    return (
      <p ref={ref} className="thread-older thread-older-start">
        Start of the conversation
      </p>
    );
  }
  // One button throughout (the error notice only appears above it), so focus stays on it.
  return (
    <div className="thread-older">
      {state.error ? (
        <p className="bp-notice" data-tone="danger" role="alert">
          Couldn’t load older messages. {state.error}
        </p>
      ) : null}
      <Button variant={state.error ? "secondary" : "ghost"} size="sm" onClick={load} aria-disabled={state.loading || undefined}>
        {state.loading ? "Loading older messages" : state.error ? "Try again" : "Load older messages"}
      </Button>
    </div>
  );
}

function interleave(messages: MessageView[], events: AuditEntry[]): Item[] {
  const items: Item[] = [
    ...messages.map((m) => ({ kind: "message" as const, at: m.date, message: m })),
    ...events.map((e) => ({ kind: "event" as const, at: e.at, entry: e })),
  ];
  return items.toSorted((a, b) => Date.parse(a.at) - Date.parse(b.at));
}

/** First names of the people a message went to: "to Nadia", "to Nadia and Sam". */
function toLine(m: MessageView): string {
  const names = [...m.to, ...m.cc].map((a) => (a.name?.trim() ? a.name.trim().split(/\s+/)[0]! : a.address));
  if (!names.length) return "to (no recipients)";
  return `to ${names.length > 2 ? `${names.slice(0, 2).join(", ")} +${names.length - 2}` : names.join(" and ")}`;
}

/**
 * One message: avatar, who, when, then the body under the name. Earlier messages show as one line
 * until opened. A team member's avatar carries the ring of the mailbox it went out from.
 */
function Message({
  message: m,
  mailboxId,
  conversationId,
  mailbox,
  open,
  collapsible,
  onToggle,
  query,
  now,
  photoUrl,
  onPhotoError,
}: {
  message: MessageView;
  mailboxId: string;
  conversationId: string;
  mailbox?: MailboxSummary;
  open: boolean;
  collapsible: boolean;
  onToggle: () => void;
  query?: string;
  now: number;
  /** The sender's photo, for a message an E-Board member sent. */
  photoUrl?: string;
  onPhotoError?: () => void;
}) {
  const outbound = m.direction === "outbound";
  const member = outbound && m.sentBy ? memberPerson(m.sentBy) : undefined;
  const photo = member ? photoUrl : undefined;
  const who = member ? member.name : displayName(m.from);
  const person = member ?? m.from;
  const ring = outbound ? (mailbox?.id ?? "other") : undefined;
  const from = outbound ? `via ${mailbox?.address ?? m.from.address}` : m.from.address;

  if (!open) {
    return (
      <button type="button" className="message message-collapsed" onClick={onToggle} aria-expanded={false}>
        <Avatar person={person} ring={ring} photoUrl={photo} onPhotoError={onPhotoError} />
        <span className="message-collapsed-from">{who}</span>
        <span className="message-collapsed-snippet">{m.snippet}</span>
        <time dateTime={m.date}>{age(m.date, now)}</time>
      </button>
    );
  }

  return (
    <article
      className="message"
      data-direction={m.direction}
      data-message-id={m.id}
      tabIndex={-1}
      aria-label={`${who}, ${messageTime(m.date)}`}
    >
      <header className="message-head">
        <Avatar person={person} ring={ring} photoUrl={photo} onPhotoError={onPhotoError} />
        <strong className="message-from" title={`${who} <${m.from.address}>`}>
          {who}
        </strong>
        {outbound ? <span className="message-to">{toLine(m)}</span> : null}
        {outbound && m.sendStatus ? <SendState status={m.sendStatus} /> : null}
        <span className="message-address">{from}</span>
        <time dateTime={m.date} className="message-time" title={messageTime(m.date)}>
          {shortTime(m.date, now)}
        </time>
        {collapsible ? (
          <IconButton label="Collapse message" aria-expanded={true} onClick={onToggle}>
            <ChevronUp />
          </IconButton>
        ) : null}
      </header>
      <div className="message-content">
        {m.remoteContentBlocked ? (
          <p className="message-notice">
            <ImageOff aria-hidden="true" />
            Remote images are blocked so senders can’t tell when you open this email.
          </p>
        ) : null}
        {m.truncated ? <TruncatedNote message={m} mailboxId={mailboxId} conversationId={conversationId} /> : null}
        <MessageBody message={m} query={query} />
        <MessageFiles message={m} mailboxId={mailboxId} conversationId={conversationId} />
      </div>
    </article>
  );
}

/**
 * The files attached to a message, each one a download. Like Download original, every click asks for
 * a new five-minute link by the file's own index and saves it from this tab (`downloadHere`), so a
 * link is never kept or reused. The download starts from onSuccess, so it still happens if the
 * message closes first. Files on a message flagged as spam are listed without a download: the mail
 * service refuses them, and the banner above the messages says so.
 */
function MessageFiles({ message: m, mailboxId, conversationId }: { message: MessageView; mailboxId: string; conversationId: string }) {
  const files = m.attachments.filter((a) => !a.inline);
  const download = useMutation({
    mutationKey: ["attachment", mailboxId, conversationId, m.id],
    mutationFn: (a: AttachmentMeta) => api.attachmentLink(mailboxId, conversationId, m.id, a.index),
    onSuccess: ({ url }) => downloadHere(url),
  });
  // Every file whose link is on its way, including one clicked before another.
  const opening = useMutationState({
    filters: { mutationKey: ["attachment", mailboxId, conversationId, m.id], status: "pending" },
    select: (mutation) => mutation.state.variables,
  }).flatMap((v) => (isAttachment(v) ? [v.index] : []));
  if (!files.length) return null;
  const spam = m.flags.includes("spam");
  const failed = download.isError ? download.variables : undefined;
  return (
    <>
      <ul className="message-files">
        {files.map((a) =>
          spam ? (
            <li key={a.index}>
              <span className="message-file">
                <Paperclip size={14} aria-hidden="true" />
                <span>{a.filename}</span>
                <span className="bp-num">{formatSize(a.size)}</span>
              </span>
            </li>
          ) : (
            <li key={a.index}>
              <button
                type="button"
                className="message-file bp-touch"
                aria-label={`Download ${a.filename}, ${formatSize(a.size)}`}
                aria-disabled={opening.includes(a.index) || undefined}
                aria-busy={opening.includes(a.index) || undefined}
                onClick={() => {
                  if (!opening.includes(a.index)) download.mutate(a);
                }}
              >
                <Paperclip size={14} aria-hidden="true" />
                <span>{a.filename}</span>
                <span className="bp-num">{opening.includes(a.index) ? "Opening" : formatSize(a.size)}</span>
                <Download size={14} aria-hidden="true" className="message-file-icon" />
              </button>
            </li>
          ),
        )}
      </ul>
      {failed ? (
        <p className="bp-notice" data-tone="danger" role="alert">
          Couldn’t download {failed.filename}. {errorMessage(download.error)}
        </p>
      ) : null}
    </>
  );
}

function isAttachment(v: unknown): v is AttachmentMeta {
  return typeof v === "object" && v !== null && "index" in v && typeof v.index === "number";
}

/**
 * A message too large to show whole: the mail service sent its text cut short, without formatting.
 * The full message downloads as the original email, from this tab. Each click asks for a new link
 * (it works for five minutes), so a link is never kept or reused. Messages flagged as spam can't be
 * downloaded.
 */
function TruncatedNote({ message: m, mailboxId, conversationId }: { message: MessageView; mailboxId: string; conversationId: string }) {
  // The download starts from onSuccess, so it still happens if this note unmounts first.
  const original = useMutation({
    mutationFn: () => api.originalLink(mailboxId, conversationId, m.id),
    onSuccess: ({ url }) => downloadHere(url),
  });
  const spam = m.flags.includes("spam");
  return (
    <>
      <p className="bp-notice message-truncated">
        <FileText aria-hidden="true" />
        <span>
          {spam
            ? "This message is too long to show in full. It was flagged as spam, so the original can’t be downloaded."
            : "This message is too long to show in full."}
        </span>
        {spam ? null : (
          <Button
            size="sm"
            onClick={() => {
              if (!original.isPending) original.mutate();
            }}
            aria-disabled={original.isPending || undefined}
          >
            {original.isPending ? "Opening" : "Download original"}
          </Button>
        )}
      </p>
      {original.isError ? (
        <p className="bp-notice" data-tone="danger" role="alert">
          {originalError(original.error)}
        </p>
      ) : null}
    </>
  );
}

function originalError(err: unknown): string {
  if (err instanceof ApiFailure && err.status === 403) return "Couldn’t download the original. Messages flagged as spam can’t be downloaded.";
  return `Couldn’t download the original. ${errorMessage(err)}`;
}

/** A sent message's state, shown only when it isn't a plain success. */
function SendState({ status }: { status: NonNullable<MessageView["sendStatus"]> }) {
  if (status === "accepted" || status === "delivered") return null;
  const text: Record<Exclude<typeof status, "accepted" | "delivered">, string> = {
    pending: "Sending",
    delayed: "Delayed, still trying",
    bounced: "Bounced",
    complained: "Marked as spam by recipient",
    rejected: "Not sent",
    failed: "Not sent",
    unknown: "Not confirmed",
  };
  const bad = status === "bounced" || status === "complained" || status === "rejected" || status === "failed";
  return (
    <span className="message-send" data-bad={bad || undefined}>
      {text[status]}
    </span>
  );
}

function formatSize(bytes: number): string {
  if (bytes < 1024) return `${bytes} B`;
  if (bytes < 1024 * 1024) return `${Math.round(bytes / 1024)} KB`;
  return `${(bytes / 1024 / 1024).toFixed(1)} MB`;
}
