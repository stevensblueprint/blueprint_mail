import { ApiFailure } from "@/api/client";
import type { ConversationSummary, MessageView, SendAttemptView, SendStatus } from "@/api/types";
import { displayName } from "@/lib/format";

/**
 * Where a send stands, as the footer reports it. "sent" only follows an accepted or delivered
 * attempt from the API; anything the client cannot confirm is "unknown", never "sent".
 */
export type SendState =
  | { kind: "idle" }
  | { kind: "sending" }
  | { kind: "sent"; note?: string }
  | { kind: "unknown"; message: string }
  | { kind: "failed"; message: string }
  /** Someone else wrote in this conversation after the member opened it. Nothing was sent. */
  | { kind: "replied"; message: string; newer: MessageView[] };

/** How an attempt status reads to the composer. */
export function outcomeOf(status: SendStatus): "sent" | "failed" | "unknown" {
  switch (status) {
    case "accepted":
    case "delayed":
    case "delivered":
    case "complained":
      return "sent";
    case "failed":
    case "rejected":
    case "bounced":
      return "failed";
    case "pending":
    case "unknown":
      return "unknown";
  }
}

/** Plain sentence for an attempt that did not go out. */
export function failedMessage(attempt: SendAttemptView): string {
  if (attempt.status === "bounced") return "The recipient’s server sent this message back. Check the address.";
  if (attempt.status === "rejected") return "The mail provider refused this message. Nothing was sent.";
  switch (attempt.error?.category) {
    case "rejected":
      return "The mail provider refused this message. Nothing was sent.";
    case "throttled":
      return "The mail provider is busy. Nothing was sent. Try again in a minute.";
    case "quota":
      return "Sending limit reached. Nothing was sent. Try again later.";
    case "invalid":
      return "The mail provider refused part of this message. Nothing was sent.";
    default:
      return "Sending failed before anything went out. Try again.";
  }
}

export const UNKNOWN_MESSAGE = "Couldn’t confirm this message went out. Trying again won’t send a second copy.";

/** Sending while the browser is offline fails at once; nothing is queued. */
export const OFFLINE_SEND_MESSAGE = "You’re offline, so nothing was sent. Your draft is still here. Send it once you’re back online.";

/**
 * Maps a thrown send error. 4xx answers mean the API refused before sending; a 5xx or a dropped
 * connection means the send may or may not have happened, so it is "unknown" and gets checked.
 */
export function classifySendError(
  err: unknown,
):
  | { kind: "failed"; message: string; rotateKey?: boolean }
  | { kind: "unknown" }
  | { kind: "replied"; message: string; conversation: ConversationSummary } {
  if (!(err instanceof ApiFailure) || err.status >= 500) return { kind: "unknown" };
  // A reply refused because of a newer message carries the conversation; a reused request key does not.
  if (err.code === "conflict" && isConversation(err.current)) {
    return { kind: "replied", message: ensureSentence(err.message), conversation: err.current };
  }
  switch (err.code) {
    case "send_in_progress":
      return { kind: "unknown" };
    case "invalid":
    case "quota_exceeded":
      // The API's own sentences for these are written for people ("Add at least one recipient.").
      return { kind: "failed", message: ensureSentence(err.message) };
    case "mailbox_unavailable":
      return { kind: "failed", message: "This mailbox can’t send yet. Nothing was sent." };
    case "conflict":
      return { kind: "failed", message: "This message changed since your last try. Nothing was sent. Send it again.", rotateKey: true };
    case "unauthenticated":
      return { kind: "failed", message: "Your session ended, so nothing was sent. Your draft is still on this device. Sign in, then send it again." };
    case "forbidden":
      return { kind: "failed", message: "Your account no longer has access to Blueprint Mail. Nothing was sent." };
    case "not_found":
      return { kind: "failed", message: "Couldn’t find this conversation. Nothing was sent." };
    default:
      return { kind: "failed", message: "The mail service refused this message. Nothing was sent." };
  }
}

function isConversation(value: unknown): value is ConversationSummary {
  return typeof value === "object" && value !== null && "mailboxId" in value && "messageCount" in value;
}

/**
 * "Bob Ruiz replied while you were writing." from the newest message that arrived. Without it (the
 * refresh failed) the API's own sentence says who wrote, minus its "Nothing was sent", which follows.
 */
export function conflictHeadline(newer: MessageView[], apiMessage: string): string {
  const latest = newer.at(-1);
  if (latest) {
    const outbound = latest.direction === "outbound";
    const who = outbound && latest.sentBy ? latest.sentBy.name : displayName(latest.from);
    return `${who} ${outbound ? "replied" : "sent a new message"} while you were writing.`;
  }
  return apiMessage.replace(/\s*Nothing was sent\.?\s*$/, "").trim() || "Someone else wrote in this conversation.";
}

/** Messages after the one with `id` (by date, then id); just the newest when `id` is not in the list. */
export function messagesAfter(messages: MessageView[], id: string | undefined): MessageView[] {
  const seen = id ? messages.find((m) => m.id === id) : undefined;
  if (!seen) return messages.slice(-1);
  return messages.filter((m) => m.id !== id && (m.date > seen.date || (m.date === seen.date && m.id > seen.id)));
}

function ensureSentence(s: string): string {
  const t = s.trim();
  return /[.!?]$/.test(t) ? t : `${t}.`;
}

export const POLL_DELAYS_MS = [1500, 3000, 6000];

export function wait(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const t = setTimeout(resolve, ms);
    signal.addEventListener(
      "abort",
      () => {
        clearTimeout(t);
        reject(new DOMException("aborted", "AbortError"));
      },
      { once: true },
    );
  });
}
