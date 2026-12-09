import type { Address } from "@/api/types";
import type { SubjectPart } from "./fillins";

/** A draft kept in this browser only. Attachments are not kept (they can be large). */
export interface Draft {
  v: 1;
  to: Address[];
  cc: Address[];
  subject?: string;
  /** A template subject with fill-ins still to fill in; `subject` is unused while it's set. */
  subjectFillIns?: SubjectPart[];
  mailboxId?: string;
  html: string;
  /** Signature choice: an id, or null for none. Missing means "use my default". */
  signatureId?: string | null;
  quotePrevious?: boolean;
  /**
   * The fill-ins the draft's templates brought ("organization", "link"). Send refuses while any of
   * them is in the text, as a chip or as plain "[organization]".
   */
  fillIns?: string[];
  /**
   * The key of this draft's next send, kept before it goes out: a send of the same draft after
   * reopening reuses it, so the API returns the earlier attempt instead of sending a second copy.
   */
  requestKey: string;
  savedAt: string;
}

const PREFIX = "bp-mail:draft:v1";

export function replyDraftKey(sub: string, mailboxId: string, conversationId: string): string {
  return `${PREFIX}:${sub}:reply:${mailboxId}:${conversationId}`;
}

export function newDraftKey(sub: string): string {
  return `${PREFIX}:${sub}:new`;
}

export function loadDraft(key: string): Draft | undefined {
  try {
    const raw = window.localStorage.getItem(key);
    if (!raw) return undefined;
    const d = JSON.parse(raw) as Partial<Draft>;
    if (d?.v !== 1 || typeof d.html !== "string" || !Array.isArray(d.to) || !Array.isArray(d.cc) || typeof d.requestKey !== "string") return undefined;
    // A malformed subject from an older or edited draft falls back to the plain subject.
    if (d.subjectFillIns !== undefined && !validParts(d.subjectFillIns)) delete d.subjectFillIns;
    if (d.fillIns !== undefined && !(Array.isArray(d.fillIns) && d.fillIns.every((n) => typeof n === "string"))) delete d.fillIns;
    return d as Draft;
  } catch {
    return undefined;
  }
}

/** Returns false when the browser would not store it (private mode, quota, blocked storage). */
export function saveDraft(key: string, draft: Draft): boolean {
  try {
    window.localStorage.setItem(key, JSON.stringify(draft));
    return true;
  } catch {
    return false;
  }
}

export function clearDraft(key: string): void {
  try {
    window.localStorage.removeItem(key);
  } catch {
    // Storage blocked: nothing was stored, so nothing to clear.
  }
}

function validParts(parts: unknown): parts is SubjectPart[] {
  return (
    Array.isArray(parts) &&
    parts.some((p) => typeof (p as { fillIn?: unknown })?.fillIn === "string") &&
    parts.every((p) => typeof (p as { text?: unknown })?.text === "string" || typeof (p as { fillIn?: unknown })?.fillIn === "string")
  );
}

/** What a draft says, without when it was saved or its send key: equal for the same message. */
export function draftRevision(d: Draft): string {
  return JSON.stringify([d.to, d.cc, d.subject ?? "", d.subjectFillIns ?? null, d.mailboxId ?? "", d.html, d.signatureId ?? null, d.quotePrevious ?? null]);
}
