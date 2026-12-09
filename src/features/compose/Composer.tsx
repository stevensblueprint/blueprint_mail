import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type KeyboardEvent, type MouseEvent, type ReactNode } from "react";
import { onlineManager, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUp, Check, EllipsisVertical, LoaderCircle, MoreHorizontal, Paperclip, Trash2, Type, X } from "lucide-react";
import { afterProfile, afterSend, afterTemplate } from "@/api/cache";
import { api, ApiFailure } from "@/api/client";
import { conversationQuery, signaturesQuery } from "@/api/queries";
import type {
  Address,
  ConversationDetail,
  ConversationSummary,
  MailboxSummary,
  Me,
  MessageView,
  SendAttemptView,
  SendResponse,
  Template,
} from "@/api/types";
import { offerWelcomeAfterSend } from "@/app/welcome";
import { Button, FieldRow, IconButton, Kbd, MailboxChip, MenuContent, MenuItem, MenuRoot, MenuTrigger, SplitButton, TextInput } from "@/design";
import { displayName, messageTime, pluralForm, STATUS_LABEL } from "@/lib/format";
import { motionMs, play } from "@/lib/motion";
import { ariaShortcut, shortcutKeys, type ShortcutKey } from "@/lib/platform";
import { RichEditor, type RichEditorHandle } from "@/features/editor/RichEditor";
import { cleanSignatureHtml, previewSignatureHtml } from "@/features/editor/clean";
import { senderLabel } from "@/features/profile/parts";
import { afterClick, FILL_IN_SCOPE, FILL_IN_WINDOW, FillInChip, FillInHostContext, focusFirstFillIn, type FillInHost } from "@/features/editor/FillInChip";
import { addFiles, formatSize, type PendingAttachment } from "./attachments";
import {
  bodyForSend,
  checkLink,
  countFillIns,
  fillInNames,
  fillInsToText,
  fillKnown,
  fillKnownHtml,
  joinSubject,
  knownFillIns,
  splitFillIns,
  subjectFillIns,
  toFillIns,
  uniqueFillIns,
  UnfilledFillIns,
  type SubjectPart,
} from "./fillins";
import { clearDraft, draftRevision, loadDraft, saveDraft, type Draft } from "./drafts";
import { SignatureMenu, TemplatePicker } from "./pickers";
import { suggestFor } from "./suggestions";
import { RecipientField, type RecipientFieldHandle } from "./RecipientField";
import {
  classifySendError,
  conflictHeadline,
  failedMessage,
  messagesAfter,
  OFFLINE_SEND_MESSAGE,
  outcomeOf,
  POLL_DELAYS_MS,
  UNKNOWN_MESSAGE,
  wait,
  type SendState,
} from "./send";
import "./compose.css";

export type ComposerMode =
  | { kind: "reply"; conversation: ConversationDetail; mailbox: MailboxSummary }
  | { kind: "new"; mailboxes: MailboxSummary[]; defaultMailboxId?: string };

type Intent = "send" | "resolve";

type Payload = {
  to: Address[];
  cc: Address[];
  html: string;
  attachments?: { filename: string; contentType: string; contentBase64: string }[];
  quotePrevious?: boolean;
  mailboxId?: string;
  subject?: string;
};

/** One send as posted. `expectLatest` is the newest message the member saw. */
type PostedRequest = { key: string; payload: Payload; expectLatest?: string };

/** Mod-Enter runs the primary action: Send and resolve in a reply, Send in a new email. */
const SEND_KEYS: ShortcutKey[] = ["Mod", "Enter"];

const RESOLVED_NOTE = "Sent and resolved";

function isSummary(value: unknown): value is ConversationSummary {
  return typeof value === "object" && value !== null && "mailboxId" in value && "version" in value && "lastDirection" in value;
}

/** A send went out, but the correspondent wrote again: the conversation stays where it is. */
const newerNote = (c: ConversationSummary) => `Sent. A new message arrived, so it stays in ${STATUS_LABEL[c.status]}.`;

/**
 * After a reply with "Send and resolve": resolve it at the version the send returned, only while an
 * outbound message (this reply) is still the latest thing in the conversation. The send's answer
 * can already show a newer inbound message: one that landed while the reply went out, or before a
 * lost answer was recovered by polling or by a same-key retry. If the version moved on, look again:
 * resolve only when the reply is still the latest (a read mark or a status sync moved it). Anything
 * newer, such as a new question from the correspondent, keeps the conversation where it is, and the
 * note says so.
 */
async function resolveAfterSend(
  sent: ConversationSummary,
  reread: () => Promise<ConversationSummary>,
): Promise<{ conversation: ConversationSummary; note: string }> {
  if (sent.status === "resolved") return { conversation: sent, note: RESOLVED_NOTE };
  if (sent.lastDirection !== "outbound") return { conversation: sent, note: newerNote(sent) };
  try {
    return { conversation: await api.setStatus(sent.mailboxId, sent.id, { status: "resolved", expectedVersion: sent.version }), note: RESOLVED_NOTE };
  } catch (err) {
    if (!(err instanceof ApiFailure && err.code === "conflict")) throw err;
    const current = isSummary(err.current) ? err.current : await reread();
    if (current.status === "resolved") return { conversation: current, note: RESOLVED_NOTE };
    if (current.lastDirection === "outbound" && current.lastActivityAt === sent.lastActivityAt) {
      const resolved = await api.setStatus(current.mailboxId, current.id, { status: "resolved", expectedVersion: current.version });
      return { conversation: resolved, note: RESOLVED_NOTE };
    }
    return { conversation: current, note: newerNote(current) };
  }
}
/** "Nadia" from "Nadia Haddad"; the address when there is no name. */
function firstName(a: Address | undefined): string | undefined {
  if (!a) return undefined;
  return a.name?.trim().split(/\s+/)[0] || a.address;
}

/** Blank: no words and no image. */
function isBlankHtml(html: string): boolean {
  return !html.replace(/<[^>]*>/g, "").replace(/&nbsp;/g, " ").trim() && !/<img\b/i.test(html);
}

/**
 * The composer shared by the reply box and the new-email dialog: From, To, Cc, Subject (new email
 * only), the editor, signature, quote toggle, attachments and send controls.
 *
 * A reply rests as one line ("Reply to Nadia…") and opens when anything in it takes focus. Its To,
 * Cc and From show as a summary until "Edit" opens the fields.
 */
export function Composer({
  me,
  mode,
  draftKey,
  onSent,
  onDiscard,
  autoFocus,
  header,
}: {
  me: Me;
  mode: ComposerMode;
  draftKey: string;
  onSent?: (result: SendResponse) => void;
  /** Called after the draft is discarded (the dialog closes itself here). */
  onDiscard?: () => void;
  autoFocus?: "to" | "body";
  header?: ReactNode;
}) {
  const uid = useId();
  const ids = {
    from: `${uid}-from`,
    to: `${uid}-to`,
    cc: `${uid}-cc`,
    subject: `${uid}-subject`,
    body: `${uid}-body`,
    bodyError: `${uid}-body-error`,
    subjectError: `${uid}-subject-error`,
    notice: `${uid}-notice`,
  };

  const isReply = mode.kind === "reply";
  const sendable = useMemo(
    () => (mode.kind === "new" ? mode.mailboxes.filter((m) => m.canSend && m.status === "active") : []),
    [mode],
  );
  const defaults = useMemo(
    () =>
      mode.kind === "reply"
        ? { to: mode.conversation.replyDefaults.to, cc: mode.conversation.replyDefaults.cc }
        : { to: [] as Address[], cc: [] as Address[] },
    [mode],
  );

  const [initial] = useState<Draft | undefined>(() => loadDraft(draftKey));
  /** The mailbox a new email starts from: a draft that only changes it is still a draft. */
  const defaultMailboxId = mode.kind === "new" ? (sendable.find((m) => m.id === mode.defaultMailboxId) ?? sendable[0])?.id : undefined;
  const [to, setTo] = useState<Address[]>(initial?.to ?? defaults.to);
  const [cc, setCc] = useState<Address[]>(initial?.cc ?? defaults.cc);
  const [showCc, setShowCc] = useState((initial?.cc ?? defaults.cc).length > 0);
  const [subject, setSubject] = useState(initial?.subject ?? "");
  const [mailboxId, setMailboxId] = useState<string | undefined>(() => {
    if (mode.kind === "reply") return mode.mailbox.id;
    const wanted = initial?.mailboxId ?? mode.defaultMailboxId;
    return (sendable.find((m) => m.id === wanted) ?? sendable[0])?.id;
  });
  const [html, setHtml] = useState(initial?.html ?? "");
  const [signatureChoice, setSignatureChoice] = useState<string | null | undefined>(initial?.signatureId);
  const [quote, setQuote] = useState(initial?.quotePrevious ?? true);
  const [attachments, setAttachments] = useState<PendingAttachment[]>([]);
  /** Files picked and still being read. Send waits for them, so an email never goes out without one. */
  const [reading, setReading] = useState(0);
  /** Bumped when the draft is cleared, so a read that finishes afterwards doesn't attach to the next one. */
  const fileRound = useRef(0);
  const [toolbar, setToolbar] = useState(false);
  const [sendState, setSendState] = useState<SendState>({ kind: "idle" });
  const [savedAt, setSavedAt] = useState<string | undefined>(initial?.savedAt);
  const [problem, setProblem] = useState<string>();
  const [errors, setErrors] = useState<{ to?: string; subject?: string; body?: string }>({});
  const [focused, setFocused] = useState(Boolean(autoFocus));
  const [fieldsOpen, setFieldsOpen] = useState(!isReply);
  /** A template subject while it still has fill-ins; `subject` takes over once they're filled in. */
  const [subjectParts, setSubjectParts] = useState<SubjectPart[] | undefined>(initial?.subjectFillIns);
  /**
   * The fill-ins this draft's templates brought. Send refuses while any is left, as a chip or as
   * plain "[organization]" text, so none reaches the outbox whatever happened to the text.
   */
  const [templateFillIns, setTemplateFillIns] = useState<string[]>(() =>
    uniqueFillIns([...(initial?.fillIns ?? []), ...fillInNames(initial?.html ?? ""), ...subjectFillIns(initial?.subjectFillIns)]),
  );
  /** A send was stopped because fill-ins are left: the count shows beside Send until they're done. */
  const [blocked, setBlocked] = useState(false);
  /** Each refused Send: the count beside Send slides in the first time and gives a small shake after. */
  const [refusals, setRefusals] = useState({ n: 0, again: false });
  const inlineStatus = useRef<HTMLSpanElement>(null);
  useEffect(() => {
    const el = inlineStatus.current;
    if (!refusals.n || !el) return;
    if (refusals.again) {
      const x = ["0", "-3px", "3px", "-2px", "0"].map((v) => ({ transform: `translateX(${v})` }));
      void play(el, x, motionMs("slow"));
    } else {
      void play(el, [{ opacity: 0, transform: "translateX(4px)" }, { opacity: 1, transform: "translateX(0)" }], motionMs("base"));
    }
  }, [refusals]);
  /** "Save as template": the name being typed, or undefined while the row is closed. */
  const [templateName, setTemplateName] = useState<string>();
  const [templateBusy, setTemplateBusy] = useState(false);
  const [templateError, setTemplateError] = useState<string>();
  const [footNote, setFootNote] = useState<string>();
  const root = useRef<HTMLDivElement>(null);
  const templateInput = useRef<HTMLInputElement>(null);
  /** "Save as template" was chosen: when its menu closes, focus goes to the name field. */
  const toTemplateName = useRef(false);
  const blurTimer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(blurTimer.current), []);

  const editor = useRef<RichEditorHandle>(null);
  const toField = useRef<RecipientFieldHandle>(null);
  const ccField = useRef<RecipientFieldHandle>(null);
  const subjectInput = useRef<HTMLInputElement>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const requestKey = useRef(initial?.requestKey ?? crypto.randomUUID());
  const lastPayload = useRef<string | undefined>(undefined);
  /** The draft as it was when its send went out, to tell later edits apart once the send is confirmed. */
  const submitted = useRef<{ key: string; revision: string } | undefined>(undefined);
  const queryClient = useQueryClient();
  const busy = useRef(false);
  const intent = useRef<Intent>(isReply ? "resolve" : "send");
  const poller = useRef<AbortController | null>(null);
  const alive = useRef(true);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
      poller.current?.abort();
    };
  }, []);

  const mailbox: MailboxSummary | undefined =
    mode.kind === "reply" ? mode.mailbox : sendable.find((m) => m.id === mailboxId);
  const canSend = Boolean(mailbox?.canSend && mailbox.status === "active");

  const sigList = useQuery(signaturesQuery()).data;
  const signature =
    signatureChoice === null
      ? undefined
      : signatureChoice === undefined
        ? sigList?.find((s) => s.isDefault)
        : sigList?.find((s) => s.id === signatureChoice);
  // Signatures keep their table layout and simple inline styles (see cleanSignatureHtml).
  const signatureHtml = useMemo(() => (signature ? cleanSignatureHtml(signature.html) : ""), [signature]);
  // The preview shows links as text, so they are not extra tab stops inside the composer.
  const signaturePreview = useMemo(() => (signature ? previewSignatureHtml(signature.html, "cmp-sig-link") : ""), [signature]);

  // What the draft holds right now, for the autosave and for sends that finish after a later render.
  const fields = { to, cc, subject, subjectParts, mailboxId, html, signatureChoice, quote, templateFillIns };
  const latest = useRef(fields);
  useLayoutEffect(() => {
    latest.current = fields;
  });
  /** The draft as stored. `override` replaces fields read at send time (committed recipients, the editor's HTML). */
  const draftOf = (key: string, override: Partial<typeof fields> = {}): Draft => {
    const f = { ...latest.current, ...override };
    return {
      v: 1,
      to: f.to,
      cc: f.cc,
      html: f.html,
      requestKey: key,
      savedAt: new Date().toISOString(),
      ...(isReply ? { quotePrevious: f.quote } : { subject: f.subject, mailboxId: f.mailboxId }),
      ...(!isReply && f.subjectParts ? { subjectFillIns: f.subjectParts } : {}),
      ...(f.signatureChoice !== undefined ? { signatureId: f.signatureChoice } : {}),
      ...(f.templateFillIns.length ? { fillIns: f.templateFillIns } : {}),
    };
  };
  /** Nothing to keep: no words, no subject, and the recipients and mailbox it started with. */
  const isBlankDraft = (f: typeof fields) =>
    isBlankHtml(f.html) &&
    !f.subject.trim() &&
    !f.subjectParts &&
    sameAddresses(f.to, defaults.to) &&
    sameAddresses(f.cc, defaults.cc) &&
    (isReply || f.mailboxId === defaultMailboxId);

  // Autosave to this browser. A blank draft is removed instead. A save still waiting when the
  // composer closes (another conversation opened) happens at once.
  const pendingSave = useRef<() => void>(undefined);
  useEffect(() => () => pendingSave.current?.(), []);
  useEffect(() => {
    const save = () => {
      pendingSave.current = undefined;
      if (isBlankDraft(latest.current)) {
        clearDraft(draftKey);
        setSavedAt(undefined);
        return;
      }
      const draft = draftOf(requestKey.current);
      const ok = saveDraft(draftKey, draft);
      setSavedAt(ok ? draft.savedAt : undefined);
    };
    pendingSave.current = save;
    const t = setTimeout(save, 600);
    return () => clearTimeout(t);
    // oxlint-disable-next-line react/exhaustive-deps -- save reads the latest fields through `latest`; these are what trigger it
  }, [draftKey, to, cc, subject, subjectParts, mailboxId, html, signatureChoice, quote, templateFillIns, isReply]);

  const edited = () => {
    if (sendState.kind === "sent") setSendState({ kind: "idle" });
    setFootNote(undefined);
  };

  // ---- fill-ins -----------------------------------------------------------------------------

  const subjectLeft = subjectParts?.filter((p) => "fillIn" in p).length ?? 0;
  const fillInsLeft = countFillIns(html) + subjectLeft;
  const bookingLink = me.profile.bookingLink;
  const participants = mode.kind === "reply" ? mode.conversation.participants : undefined;
  // On a phone without an on-screen keyboard, the active fill-in's suggestions show here, just above
  // the toolbar. On a desktop they sit above the chip itself (FillInChip).
  const [fillStrip, setFillStrip] = useState<HTMLDivElement | null>(null);
  /** A booking link waiting for the click that filled its chip in to land (cleared by Discard). */
  const pendingBookingLink = useRef<string | undefined>(undefined);
  const fillInHost = useMemo<FillInHost>(
    () => ({
      describe: (prompt) => suggestFor(prompt, { to, cc, participants: participants ?? [], bookingLink, now: new Date() }),
      checkLink,
      hasBookingLink: Boolean(bookingLink),
      saveBookingLink: (link, leaving) => {
        const save = () =>
          api
            .updateProfile({ bookingLink: link })
            .then((profile) => afterProfile(queryClient, profile))
            .catch(() => {
              if (alive.current) setProblem("Your booking link wasn’t saved. You can add it in Settings, under Profile.");
            });
        if (!leaving) return void save();
        // Filled in because focus left the chip: if that click discarded or closed the draft, the
        // member's profile stays as it was.
        pendingBookingLink.current = link;
        afterClick(() => {
          if (pendingBookingLink.current !== link) return;
          pendingBookingLink.current = undefined;
          const el = root.current;
          if (alive.current && el?.isConnected && !el.closest("[data-closing]")) void save();
        });
      },
      strip: fillStrip,
    }),
    [to, cc, participants, bookingLink, queryClient, fillStrip],
  );

  /** Fills in one of the subject's fill-ins (or drops it, with ""). The last one makes it a plain subject again. */
  const fillSubject = (index: number, value: string) => {
    if (!subjectParts) return;
    const next = subjectParts.map((p, i) => (i === index ? { text: value } : p));
    const joined = joinSubject(next);
    if (joined === undefined) {
      setSubjectParts(next);
    } else {
      setSubjectParts(undefined);
      setSubject(joined.replace(/\s{2,}/g, " "));
    }
    edited();
  };

  /** Inserts a template: what's known is filled in at once, the rest become chips to fill in. */
  const insertTemplate = (t: Template) => {
    const known = knownFillIns(me, to[0]);
    const fillSubjectNow = !isReply && !subject.trim() && !subjectParts && Boolean(t.subject);
    let subjectChips = false;
    if (fillSubjectNow) {
      const parts = splitFillIns(fillKnown(t.subject ?? "", known));
      const joined = joinSubject(parts);
      if (joined === undefined) {
        setSubjectParts(parts);
        subjectChips = true;
      } else {
        setSubject(joined);
      }
    }
    const body = toFillIns(fillKnownHtml(t.html, known));
    setTemplateFillIns((names) => uniqueFillIns([...names, ...fillInNames(body), ...subjectFillIns(splitFillIns(fillKnown(t.subject ?? "", known)))]));
    editor.current?.insertTemplate(body, !subjectChips);
    // The subject comes first: its first fill-in takes focus once it has rendered.
    if (subjectChips) requestAnimationFrame(() => root.current && focusFirstFillIn(root.current));
    setErrors((e) => ({ ...e, body: undefined, ...(fillSubjectNow ? { subject: undefined } : {}) }));
    edited();
  };

  /** "Save as template": this email's subject and text (unfilled fill-ins back to "[...]") for the whole E-Board. */
  const saveAsTemplate = async () => {
    const name = templateName?.trim() ?? "";
    if (!name) return setTemplateError("Give the template a name.");
    const body = fillInsToText(editor.current?.getHtml() ?? html);
    if (isBlankHtml(body)) return setTemplateError("Write the email first, then save it as a template.");
    const subjectText = isReply
      ? ""
      : (subjectParts ? subjectParts.map((p) => ("text" in p ? p.text : `[${p.fillIn}]`)).join("") : subject).trim();
    setTemplateBusy(true);
    setTemplateError(undefined);
    try {
      const saved = await api.createTemplate({ name, html: body, ...(subjectText ? { subject: subjectText } : {}) });
      afterTemplate(queryClient, saved);
      setTemplateName(undefined);
      setFootNote(`Saved as “${saved.name}”`);
      requestAnimationFrame(() => editor.current?.focus());
    } catch (err) {
      setTemplateError(
        err instanceof ApiFailure && err.code === "invalid" ? err.message : "The template wasn’t saved. Check your connection and try again.",
      );
    } finally {
      setTemplateBusy(false);
    }
  };

  // ---- sending ------------------------------------------------------------------------------

  function resetAfterSend() {
    pendingSave.current = undefined;
    clearDraft(draftKey);
    editor.current?.setHtml("");
    setHtml("");
    setAttachments([]);
    fileRound.current += 1;
    setProblem(undefined);
    setErrors({});
    setSavedAt(undefined);
    if (isReply) {
      setTo(defaults.to);
      setCc(defaults.cc);
      setFieldsOpen(false);
    } else {
      setTo([]);
      setCc([]);
      setSubject("");
      setSubjectParts(undefined);
    }
    setBlocked(false);
    setTemplateFillIns([]);
    requestKey.current = crypto.randomUUID();
    lastPayload.current = undefined;
    submitted.current = undefined;
  }

  async function confirmed(attempt: SendAttemptView, conversation: ConversationSummary) {
    let conv = conversation;
    let note: string | undefined;
    if (isReply && intent.current === "resolve") {
      try {
        const reread = () => queryClient.fetchQuery({ ...conversationQuery(conversation.mailboxId, conversation.id), staleTime: 0 });
        ({ conversation: conv, note } = await resolveAfterSend(conv, reread));
      } catch {
        note = "Sent, but not marked Resolved";
      }
    }
    // The thread, its row and the counts update whether or not this composer is still open.
    void afterSend(queryClient, { attempt, conversation: conv });
    offerWelcomeAfterSend(me);
    const sent = submitted.current?.key === attempt.requestKey ? submitted.current : undefined;
    if (!alive.current) {
      // Closed meanwhile: the stored draft goes only if it is still the message that went out.
      // Changed since, it stays, with a new key so sending it later is a new message.
      const stored = loadDraft(draftKey);
      if (stored?.requestKey === attempt.requestKey) {
        if (!sent || draftRevision(stored) === sent.revision) clearDraft(draftKey);
        else saveDraft(draftKey, { ...stored, requestKey: crypto.randomUUID() });
      }
      return;
    }
    // Edits made while the send was unconfirmed stay here as a draft of their own.
    const now = draftOf(requestKey.current, { html: editor.current?.getHtml() ?? latest.current.html });
    if (sent && draftRevision(now) !== sent.revision) {
      pendingSave.current = undefined;
      requestKey.current = crypto.randomUUID();
      lastPayload.current = undefined;
      submitted.current = undefined;
      saveDraft(draftKey, { ...now, requestKey: requestKey.current });
      setProblem(undefined);
      setSendState({ kind: "sent", note: `${(note ?? "Sent").replace(/\.$/, "")}. Your later changes are still here.` });
      return;
    }
    resetAfterSend();
    setSendState({ kind: "sent", note });
    onSent?.({ attempt, conversation: conv });
  }

  async function settle(attempt: SendAttemptView, conversation: ConversationSummary) {
    const outcome = outcomeOf(attempt.status);
    if (outcome === "sent") return confirmed(attempt, conversation);
    if (outcome === "failed") return setSendState({ kind: "failed", message: failedMessage(attempt) });
    setSendState({ kind: "unknown", message: UNKNOWN_MESSAGE });
    void poll(attempt.requestKey, false);
  }

  /** Asks the API a few times how an unconfirmed send ended. Never reports "sent" on its own. */
  async function poll(key: string, afterLostResponse: boolean) {
    poller.current?.abort();
    const ac = new AbortController();
    poller.current = ac;
    let recorded = false;
    for (const delay of POLL_DELAYS_MS) {
      try {
        await wait(delay, ac.signal);
        const attempt = await api.sendAttempt(key, ac.signal);
        recorded = true;
        const outcome = outcomeOf(attempt.status);
        if (outcome === "sent") {
          const conv = await queryClient.fetchQuery({ ...conversationQuery(attempt.mailboxId, attempt.conversationId), staleTime: 0 });
          if (ac.signal.aborted) return;
          return confirmed(attempt, conv);
        }
        if (outcome === "failed") return setSendState({ kind: "failed", message: failedMessage(attempt) });
      } catch (err) {
        if (ac.signal.aborted) return;
        if (!(err instanceof ApiFailure && err.status === 404)) recorded = true; // Unsure: keep "could not confirm".
      }
    }
    if (afterLostResponse && !recorded && !ac.signal.aborted && alive.current) {
      setSendState({ kind: "failed", message: "This message didn’t go out. Your draft is still here, so you can send it again." });
    }
  }

  /**
   * Sends the draft as it is now. Every way to send comes here (Send, the shortcut, Try again,
   * Send anyway), so each checks the current text and its fill-ins. `anyway` drops the
   * newer-message check after a conflict.
   */
  async function send(which: Intent, { anyway = false }: { anyway?: boolean } = {}) {
    // A file still being read would be left out; Send is disabled and says so until it's added.
    if (busy.current || reading || !canSend || !mailbox) return;
    poller.current?.abort();

    // Validate in the order the fields appear, and focus the first problem.
    // A reply's fields may be closed: then the summary's values are what gets sent.
    const nextTo = toField.current ? toField.current.commit() : to;
    const nextCc = showCc && ccField.current ? ccField.current.commit() : cc;
    const next: typeof errors = {};
    if (nextTo && nextTo.length === 0) next.to = "Add at least one recipient.";
    if (!isReply && !subjectParts && !subject.trim()) next.subject = "Add a subject.";
    if (editor.current?.isBlank() !== false && attachments.length === 0) next.body = "Write a message or attach a file.";
    setErrors(next);
    if (!nextTo || next.to) {
      setFieldsOpen(true);
      requestAnimationFrame(() => toField.current?.focus());
      return;
    }
    if (!nextCc) return ccField.current?.focus();
    if (next.subject) return subjectInput.current?.focus();
    if (next.body) return editor.current?.focus();

    // Nothing goes out with an unfilled fill-in: say how many are left and open the first one.
    // A template's fill-in that is plain text again (pasted back, say) becomes a chip first.
    let body: string;
    try {
      editor.current?.markFillIns(templateFillIns);
      let left = subjectLeft;
      if (!subjectParts && templateFillIns.length) {
        const parts = splitFillIns(subject, templateFillIns);
        const found = subjectFillIns(parts).length;
        if (found) {
          setSubjectParts(parts);
          left += found;
        }
      }
      if (left) throw new UnfilledFillIns(left);
      body = bodyForSend(editor.current?.getHtml() ?? html, templateFillIns);
    } catch (err) {
      if (!(err instanceof UnfilledFillIns)) throw err;
      setBlocked(true);
      setRefusals((r) => ({ n: r.n + 1, again: blocked }));
      // A chip made just now renders on the next frame.
      if (root.current && !focusFirstFillIn(root.current)) requestAnimationFrame(() => root.current && focusFirstFillIn(root.current));
      return;
    }
    setBlocked(false);
    const fullHtml = signatureHtml ? `${body}<p><br></p>${signatureHtml}` : body;
    const files = attachments.map(({ filename, contentType, contentBase64 }) => ({ filename, contentType, contentBase64 }));
    const payload: Payload = {
      to: nextTo,
      cc: nextCc,
      html: fullHtml,
      ...(files.length ? { attachments: files } : {}),
      ...(isReply ? { quotePrevious: quote } : { mailboxId: mailbox.id, subject: subject.trim() }),
    };
    // The request key is scoped to this member. Resending the same payload reuses it, so after an
    // accepted or uncertain send the API returns the existing attempt instead of sending again.
    // A changed payload gets a new key, and so does a definite failure (rotateKey below).
    const fingerprint = JSON.stringify(payload);
    if (lastPayload.current !== undefined && lastPayload.current !== fingerprint) requestKey.current = crypto.randomUUID();
    lastPayload.current = fingerprint;
    intent.current = which;
    // Replies name the newest message shown here. If a newer one is already stored, the API refuses
    // with a conflict and sends nothing. This catches a stale view only: two replies sent at the
    // same moment can both go out. The API answers a repeated key with its attempt, never a conflict.
    const expectLatest = mode.kind === "reply" && !anyway ? mode.conversation.messages.at(-1)?.id : undefined;
    // Offline: fail at once and keep the draft. Nothing is queued, so nothing can go out later by surprise.
    if (!onlineManager.isOnline()) {
      setProblem(undefined);
      setSendState({ kind: "failed", message: OFFLINE_SEND_MESSAGE });
      return;
    }
    // The draft is stored with the key it goes out with before it goes, so reopening it after a
    // close or a reload sends with the same key: the API answers with this attempt, not a copy.
    const draft = draftOf(requestKey.current, { to: nextTo, cc: nextCc, html: editor.current?.getHtml() ?? html });
    pendingSave.current = undefined;
    saveDraft(draftKey, draft);
    submitted.current = { key: requestKey.current, revision: draftRevision(draft) };
    await post({ key: requestKey.current, payload, expectLatest });
  }

  /** Posts one send. The editor and fields stay read-only until it settles. */
  async function post(request: PostedRequest) {
    if (busy.current) return;
    poller.current?.abort();
    busy.current = true;
    setProblem(undefined);
    setSendState({ kind: "sending" });
    try {
      const { key, payload, expectLatest } = request;
      const res =
        mode.kind === "reply"
          ? await api.reply(mode.mailbox.id, mode.conversation.id, {
              requestKey: key,
              ...payload,
              ...(expectLatest ? { expectedLatestMessageId: expectLatest } : {}),
            })
          : await api.compose({ requestKey: key, mailboxId: payload.mailboxId ?? "", subject: payload.subject ?? "", ...payload });
      await settle(res.attempt, res.conversation);
    } catch (err) {
      const c = classifySendError(err);
      if (c.kind === "replied") {
        // Nothing was sent and the key was not used. Load the thread so their message shows, keep the draft.
        let newer: MessageView[] = [];
        try {
          const fresh = await queryClient.fetchQuery({ ...conversationQuery(c.conversation.mailboxId, c.conversation.id), staleTime: 0 });
          newer = messagesAfter(fresh.messages, request.expectLatest);
        } catch {
          // The notice still says who wrote; the thread refreshes on its next poll.
        }
        if (alive.current) setSendState({ kind: "replied", message: c.message, newer });
      } else if (c.kind === "failed") {
        if (c.rotateKey) {
          requestKey.current = crypto.randomUUID();
          lastPayload.current = undefined;
        }
        setSendState({ kind: "failed", message: c.message });
      } else {
        setSendState({ kind: "unknown", message: UNKNOWN_MESSAGE });
        void poll(request.key, true);
      }
    } finally {
      busy.current = false;
    }
  }

  const primary = () => void send(isReply ? "resolve" : "send");
  /** After a conflict: the draft as it is now, without the newer-message check (same key if unchanged). */
  const sendAnyway = () => void send(intent.current, { anyway: true });
  /** After a conflict: keep the draft and go read what arrived; the next Send checks against it. */
  const reviewFirst = (newer: MessageView[]) => {
    setSendState({ kind: "idle" });
    const id = newer.at(-1)?.id;
    const el = id ? document.querySelector<HTMLElement>(`[data-message-id="${CSS.escape(id)}"]`) : null;
    if (el) {
      el.scrollIntoView({ block: "start" });
      el.focus({ preventScroll: true });
    }
  };
  /** Sends the draft as it is now: the same key while it's unchanged, so it can't go out twice. */
  const retry = () => void send(intent.current);

  const onKeyDownCapture = (e: KeyboardEvent<HTMLDivElement>) => {
    if (e.key !== "Enter" || !(e.metaKey || e.ctrlKey) || e.altKey || e.shiftKey) return;
    if ((e.target as HTMLElement).closest(".bp-popover")) return;
    e.preventDefault();
    e.stopPropagation(); // Keep the editor's own Mod-Enter (line break) from also running.
    primary();
  };

  const discard = () => {
    pendingBookingLink.current = undefined;
    poller.current?.abort();
    resetAfterSend();
    setSendState({ kind: "idle" });
    setSignatureChoice(undefined);
    onDiscard?.();
  };

  // Attach files is disabled while a read is running, so `attachments` holds every earlier file
  // when the limits are checked.
  const onFiles = async (list: FileList | null) => {
    if (!list?.length) return;
    const files = Array.from(list);
    const round = fileRound.current;
    setReading((n) => n + files.length);
    try {
      const { added, problem: p } = await addFiles(attachments, files);
      if (round !== fileRound.current) return;
      setAttachments((cur) => [...cur, ...added]);
      setProblem(p);
      if (added.length) setErrors((e) => ({ ...e, body: undefined }));
      edited();
    } finally {
      setReading((n) => n - files.length);
    }
  };

  const sending = sendState.kind === "sending";
  const totalSize = attachments.reduce((n, a) => n + a.size, 0);
  const notice =
    sendState.kind === "failed" || sendState.kind === "unknown"
      ? sendState.message
      : sendState.kind === "replied"
        ? undefined
        : !canSend
          ? cannotSendText(mode, sendable)
          : problem;
  const noticeTone = sendState.kind === "unknown" || (!canSend && sendState.kind === "idle") ? "quiet" : "danger";
  const signatureValue = signature?.id ?? "";
  const replyTo = firstName(defaults.to[0] ?? (mode.kind === "reply" ? mode.conversation.participants[0] : undefined));

  const collapsed =
    isReply &&
    !focused &&
    !fieldsOpen &&
    !toolbar &&
    canSend &&
    isBlankHtml(html) &&
    attachments.length === 0 &&
    !problem &&
    !errors.to &&
    !errors.body &&
    (sendState.kind === "idle" || sendState.kind === "sent");

  // Focus moving between the composer and its own menus (portalled, but React events still bubble
  // here) never counts as leaving: a blur only collapses if nothing inside takes focus right after.
  const onFocus = () => {
    window.clearTimeout(blurTimer.current);
    setFocused(true);
  };
  const onBlur = () => {
    window.clearTimeout(blurTimer.current);
    blurTimer.current = window.setTimeout(() => setFocused(false), 100);
  };
  // At rest the whole box is the place to click: anywhere but a button goes to the editor.
  const onRestPointer = (e: MouseEvent<HTMLDivElement>) => {
    if ((e.target as HTMLElement).closest("button, input, .ed-content")) return;
    e.preventDefault();
    editor.current?.focus();
  };

  return (
    <FillInHostContext.Provider value={fillInHost}>
    {/* oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- a pointer convenience at rest; the editor inside is the keyboard and screen reader target */}
    <div
      ref={root}
      {...{ [FILL_IN_SCOPE]: "", ...(isReply ? { [FILL_IN_WINDOW]: "" } : {}) }}
      className="cmp"
      data-mode={mode.kind}
      data-collapsed={collapsed ? "" : undefined}
      onKeyDownCapture={onKeyDownCapture}
      onFocus={onFocus}
      onBlur={onBlur}
      onMouseDown={collapsed ? onRestPointer : undefined}
    >
      {header}
      {sendState.kind === "replied" ? (
        <ReplyConflict
          message={sendState.message}
          newer={sendState.newer}
          busy={sending}
          onSendAnyway={sendAnyway}
          onReview={() => reviewFirst(sendState.newer)}
        />
      ) : null}
      {isReply && !fieldsOpen && !collapsed ? (
        <div className="cmp-lines">
          <div className="cmp-line">
            <span className="cmp-line-label">To</span>
            <span className="cmp-line-value">
              {to.length ? to.map(displayName).join(", ") : <span className="cmp-line-empty">No recipients</span>}
              {cc.length ? <span className="cmp-line-cc">{`, Cc ${cc.map(displayName).join(", ")}`}</span> : null}
            </span>
            <button type="button" className="cmp-line-toggle" aria-expanded={false} aria-label="Edit recipients" onClick={() => setFieldsOpen(true)}>
              Edit
            </button>
          </div>
          {mailbox ? (
            <div className="cmp-line">
              <span className="cmp-line-label">From</span>
              <span className="cmp-line-value cmp-line-soft">
                {senderLabel(me.name, me.senderOrganization)} <span className="cmp-token">&lt;{mailbox.address}&gt;</span>
              </span>
            </div>
          ) : null}
        </div>
      ) : null}
      <div className="cmp-fields" hidden={!fieldsOpen}>
        {fieldsOpen ? (
          <>
            <FieldRow label="From" labelId={`${ids.from}-label`}>
              <div className="cmp-from-wrap" aria-labelledby={`${ids.from}-label`} role="group">
                <MailboxChip
                  id={ids.from}
                  mailbox={mailbox}
                  choices={mode.kind === "new" ? sendable : undefined}
                  onChange={(id) => {
                    setMailboxId(id);
                    edited();
                  }}
                  disabled={sending}
                  menuLabel="Send from"
                  emptyText="No mailbox can send yet"
                />
                {mailbox ? (
                  <span className="cmp-from-as" title={`Sent as ${senderLabel(me.name, me.senderOrganization)}`}>
                    Sent as {senderLabel(me.name, me.senderOrganization)}
                  </span>
                ) : null}
              </div>
            </FieldRow>
            <RecipientField
              ref={toField}
              id={ids.to}
              label="To"
              value={to}
              autoFocus={autoFocus === "to"}
              disabled={sending}
              externalError={errors.to}
              onChange={(v) => {
                setTo(v);
                if (v.length) setErrors((e) => ({ ...e, to: undefined }));
                edited();
              }}
              trailing={
                showCc ? null : (
                  <Button variant="ghost" size="sm" onClick={() => setShowCc(true)} aria-label="Add Cc recipients">
                    Cc
                  </Button>
                )
              }
            />
            {showCc ? (
              <RecipientField
                ref={ccField}
                id={ids.cc}
                label="Cc"
                value={cc}
                disabled={sending}
                onChange={(v) => {
                  setCc(v);
                  edited();
                }}
              />
            ) : null}
          </>
        ) : null}
      </div>

      {!isReply ? (
        <div className="cmp-subject">
          {subjectParts ? (
            <div className="cmp-subject-fill" role="group" aria-label="Subject">
              {subjectParts.map((p, i) =>
                "text" in p ? (
                  // oxlint-disable-next-line react/no-array-index-key -- parts never reorder; a filled-in chip becomes text at the same index
                  <span key={i}>{p.text}</span>
                ) : (
                  <FillInChip
                    // oxlint-disable-next-line react/no-array-index-key -- as above
                    key={`${i}:${p.fillIn}`}
                    prompt={p.fillIn}
                    onCommit={(value) => fillSubject(i, value)}
                    onRemove={() => fillSubject(i, "")}
                    onLast={() => editor.current?.focus()}
                  />
                ),
              )}
            </div>
          ) : (
            <>
          <label className="bp-visually-hidden" htmlFor={ids.subject}>
            Subject
          </label>
          <input
            ref={subjectInput}
            id={ids.subject}
            className="cmp-subject-input"
            placeholder="Subject"
            value={subject}
            maxLength={300}
            autoComplete="off"
            readOnly={sending}
            aria-invalid={errors.subject ? true : undefined}
            aria-describedby={errors.subject ? ids.subjectError : undefined}
            onChange={(e) => {
              setSubject(e.target.value);
              if (e.target.value.trim()) setErrors((x) => ({ ...x, subject: undefined }));
              edited();
            }}
          />
            </>
          )}
          {errors.subject ? (
            <p id={ids.subjectError} className="cmp-field-error">
              {errors.subject}
            </p>
          ) : null}
        </div>
      ) : null}

      <div className="cmp-body" data-invalid={errors.body ? "" : undefined}>
        <RichEditor
          ref={editor}
          id={ids.body}
          label={isReply ? "Reply" : "Message"}
          describedBy={ids.bodyError}
          initialHtml={initial?.html ?? ""}
          placeholder={isReply ? (replyTo ? `Reply to ${replyTo}…` : "Write a reply") : "Write a message"}
          minRows={isReply ? 2 : 8}
          readOnly={sending}
          toolbarVisible={toolbar}
          onToolbarVisibleChange={setToolbar}
          onChange={(h) => {
            setHtml(h);
            if (errors.body) setErrors((e) => ({ ...e, body: undefined }));
            edited();
          }}
        />
        <p id={ids.bodyError} className="cmp-field-error" hidden={!errors.body}>
          {errors.body}
        </p>
        {signature && !collapsed ? (
          <div className="cmp-signature" aria-label={`Signature: ${signature.name}`} role="group">
            <div dangerouslySetInnerHTML={{ __html: signaturePreview }} />
          </div>
        ) : null}
        {isReply && !collapsed ? (
          <div className="cmp-quote">
            <IconButton
              label="Include previous message"
              aria-pressed={quote}
              disabled={sending}
              onClick={() => {
                setQuote((q) => !q);
                edited();
              }}
            >
              <MoreHorizontal />
            </IconButton>
            {quote ? <span className="cmp-quote-text">Previous message included</span> : null}
          </div>
        ) : null}
        {attachments.length ? (
          <ul className="cmp-files" aria-label={`Attachments, ${formatSize(totalSize)} of 4 MB`}>
            {attachments.map((a) => (
              <li key={a.id}>
                <Paperclip aria-hidden="true" />
                <span className="cmp-file-name">{a.filename}</span>
                <span className="cmp-file-size">{formatSize(a.size)}</span>
                <IconButton
                  label={`Remove ${a.filename}`}
                  disabled={sending}
                  onClick={() => {
                    setAttachments((cur) => cur.filter((x) => x.id !== a.id));
                    setProblem(undefined);
                  }}
                >
                  <X />
                </IconButton>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {templateName !== undefined && !collapsed ? (
        <form
          className="cmp-save-tpl"
          data-escape-local=""
          noValidate
          onSubmit={(e) => {
            e.preventDefault();
            void saveAsTemplate();
          }}
        >
          <label className="cmp-save-tpl-label" htmlFor={`${uid}-tpl-name`}>
            Template name
          </label>
          <TextInput
            ref={templateInput}
            id={`${uid}-tpl-name`}
            value={templateName}
            maxLength={80}
            autoComplete="off"
            placeholder="Sponsor follow-up"
            aria-invalid={templateError ? true : undefined}
            aria-describedby={templateError ? `${uid}-tpl-error` : `${uid}-tpl-hint`}
            onChange={(e) => {
              setTemplateName(e.target.value);
              setTemplateError(undefined);
            }}
            onKeyDown={(e) => {
              if (e.key === "Escape") {
                e.preventDefault();
                e.stopPropagation();
                setTemplateName(undefined);
                editor.current?.focus();
              }
            }}
          />
          <div className="cmp-save-tpl-actions">
            <Button variant="ghost" size="sm" onClick={() => setTemplateName(undefined)}>
              Cancel
            </Button>
            <Button variant="primary" size="sm" type="submit" disabled={templateBusy}>
              {templateBusy ? "Saving" : "Save template"}
            </Button>
          </div>
          {templateError ? (
            <p id={`${uid}-tpl-error`} className="cmp-save-tpl-note" data-tone="danger" role="alert">
              {templateError}
            </p>
          ) : (
            <p id={`${uid}-tpl-hint`} className="cmp-save-tpl-note">
              Saves this subject and text for everyone on the E-Board. Unfilled parts stay in [brackets].
            </p>
          )}
        </form>
      ) : null}
      <div className="cmp-dock">
        <div ref={setFillStrip} className="cmp-fill-strip" />
        <div className="cmp-footer">
          <div className="cmp-tools">
            <IconButton label="Attach files" disabled={sending || reading > 0} onClick={() => fileInput.current?.click()}>
              <Paperclip />
            </IconButton>
            <IconButton label="Show formatting" aria-pressed={toolbar} disabled={sending} onClick={() => setToolbar((v) => !v)}>
              <Type />
            </IconButton>
            <TemplatePicker onPick={insertTemplate} disabled={sending} />
            <input
              ref={fileInput}
              type="file"
              multiple
              hidden
              tabIndex={-1}
              onChange={(e) => {
                void onFiles(e.target.files);
                e.target.value = "";
              }}
            />
            {collapsed ? null : (
              <>
                <SignatureMenu
                  signatures={sigList}
                  value={signatureValue}
                  disabled={sending}
                  onChange={(id) => {
                    setSignatureChoice(id || null);
                    edited();
                  }}
                />
                <IconButton label="Discard draft" disabled={sending} onClick={discard}>
                  <Trash2 />
                </IconButton>
                <MenuRoot>
                  <MenuTrigger asChild>
                    <IconButton label="More options" disabled={sending}>
                      <EllipsisVertical />
                    </IconButton>
                  </MenuTrigger>
                  <MenuContent
                    label="More options"
                    align="start"
                    // "Save as template" opens a name field, which takes focus instead of this button.
                    onCloseAutoFocus={(e) => {
                      if (!toTemplateName.current) return;
                      toTemplateName.current = false;
                      e.preventDefault();
                      templateInput.current?.focus();
                    }}
                  >
                    <MenuItem
                      onSelect={() => {
                        toTemplateName.current = true;
                        setTemplateError(undefined);
                        setTemplateName((n) => n ?? "");
                      }}
                    >
                      Save as template
                    </MenuItem>
                  </MenuContent>
                </MenuRoot>
              </>
            )}
          </div>
          {notice ? (
            <span id={ids.notice} className="cmp-error" data-tone={noticeTone} role={sendState.kind === "idle" ? undefined : "alert"}>
              {notice}
            </span>
          ) : null}
          <div className="cmp-send">
            <span ref={inlineStatus} className="cmp-inline-status" role="status" data-tone={!reading && blocked && fillInsLeft ? "danger" : undefined}>
              {reading
                ? `Adding ${pluralForm(reading, "attachment", "attachments")}…`
                : blocked && fillInsLeft
                  ? `${fillInsLeft} ${pluralForm(fillInsLeft, "fill-in", "fill-ins")} left`
                  : (footNote ?? "")}
            </span>
            <StatusText state={sendState} savedAt={collapsed ? undefined : savedAt} onRetry={retry} />
            {collapsed ? (
              <span className="cmp-send-dot" aria-hidden="true">
                <ArrowUp />
              </span>
            ) : (
              <span className="cmp-kbd">
                <Kbd keys={shortcutKeys(SEND_KEYS)}>{isReply ? "to send and resolve" : "to send"}</Kbd>
              </span>
            )}
            {collapsed ? null : isReply ? (
              <SplitButton
                onClick={() => void send("resolve")}
                disabled={sending || reading > 0 || !canSend}
                keyShortcuts={ariaShortcut(SEND_KEYS)}
                menuLabel="More send options"
                menu={
                  <MenuItem onSelect={() => void send("send")} hint="Sets status to Waiting">
                    Send
                  </MenuItem>
                }
              >
                Send and resolve
              </SplitButton>
            ) : (
              <Button variant="primary" onClick={() => void send("send")} disabled={sending || reading > 0 || !canSend} aria-keyshortcuts={ariaShortcut(SEND_KEYS)}>
                Send
              </Button>
            )}
          </div>
        </div>
      </div>
    </div>
    </FillInHostContext.Provider>
  );
}

function cannotSendText(mode: ComposerMode, sendable: MailboxSummary[]): string {
  if (mode.kind === "reply") return `${mode.mailbox.address} can’t send yet, so you can’t reply here.`;
  return sendable.length ? "Choose a mailbox to send from." : "No mailbox can send yet.";
}

/** Offer a retry when sending failed or delivery is uncertain. */
function StatusText({ state, savedAt, onRetry }: { state: SendState; savedAt?: string; onRetry: () => void }) {
  let text = "";
  let retry = false;
  switch (state.kind) {
    case "sending":
      text = "Sending";
      break;
    case "sent":
      text = state.note ?? "Sent";
      break;
    case "unknown":
      text = "Not confirmed";
      retry = true;
      break;
    case "failed":
      text = "Not sent";
      retry = true;
      break;
    case "replied":
      text = "Not sent";
      break;
    case "idle":
      text = savedAt ? "Draft saved on this device" : "";
  }
  return (
    <span className="cmp-status" data-state={state.kind}>
      {/* Sending: a spinner that shows only if it takes a moment. Sent: a green check. */}
      {state.kind === "sending" ? <LoaderCircle className="cmp-status-spin" aria-hidden="true" /> : null}
      {state.kind === "sent" ? <Check className="cmp-status-mark" aria-hidden="true" /> : null}
      <span role="status" aria-live="polite">
        {text}
      </span>
      {retry ? (
        <button type="button" className="cmp-retry" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </span>
  );
}

/**
 * Someone else wrote in the conversation after this member opened it, so the reply was not sent.
 * Shows what arrived, keeps the draft, and lets the member send anyway or read the thread first.
 */
function ReplyConflict({
  message,
  newer,
  busy,
  onSendAnyway,
  onReview,
}: {
  message: string;
  newer: MessageView[];
  busy: boolean;
  onSendAnyway: () => void;
  onReview: () => void;
}) {
  return (
    <div className="cmp-conflict" role="alert">
      <p>
        <strong>{conflictHeadline(newer, message)}</strong> Nothing was sent, and your draft is still here.
      </p>
      {newer.map((m) => (
        <article key={m.id} className="cmp-conflict-msg" aria-label={`Message from ${messageAuthor(m)}`}>
          <span className="cmp-conflict-who">
            {messageAuthor(m)} <time dateTime={m.date}>{messageTime(m.date)}</time>
          </span>
          <p className="cmp-conflict-text">{m.text.trim() || "(no text)"}</p>
        </article>
      ))}
      <div className="cmp-conflict-actions">
        <Button variant="secondary" onClick={onSendAnyway} disabled={busy}>
          Send anyway
        </Button>
        <Button variant="primary" onClick={onReview} disabled={busy}>
          {pluralForm(Math.max(1, newer.length), "Read the new message", "Read the new messages")}
        </Button>
      </div>
    </div>
  );
}

function messageAuthor(m: MessageView): string {
  return m.direction === "outbound" && m.sentBy ? m.sentBy.name : displayName(m.from);
}

function sameAddresses(a: Address[], b: Address[]): boolean {
  return a.length === b.length && a.every((x, i) => x.address.toLowerCase() === b[i]?.address.toLowerCase());
}
