import type { ConversationDetail, ConversationSummary, MailboxSummary, Me, MessageView, SendAttemptView } from "@/api/types";

// Fictional people and addresses only (example.org / example.com).

export const mailbox: MailboxSummary = {
  id: "hello",
  provider: "ses",
  address: "hello@example.org",
  displayName: "Blueprint",
  status: "active",
  canSend: true,
};

export const me: Me = {
  sub: "alice",
  email: "alice@example.org",
  name: "Alice Example",
  mailboxes: [mailbox],
  senderOrganization: "Stevens Blueprint",
  profile: { sub: "alice", name: "Alice Example", role: "VP of Outreach", onboardedAt: "2026-09-01T12:00:00.000Z" },
};

export function summary(over: Partial<ConversationSummary> = {}): ConversationSummary {
  return {
    mailboxId: "hello",
    id: "c1",
    subject: "Volunteer scheduling app",
    participants: [{ address: "priya@example.com", name: "Priya Example" }],
    snippet: "Could you help us plan shifts?",
    lastActivityAt: "2026-12-08T14:00:00.000Z",
    lastDirection: "inbound",
    messageCount: 1,
    status: "needs_response",
    unread: false,
    version: 3,
    flags: [],
    ...over,
  };
}

export function message(over: Partial<MessageView> = {}): MessageView {
  return {
    id: "m1",
    direction: "inbound",
    from: { address: "priya@example.com", name: "Priya Example" },
    replyTo: [],
    to: [{ address: "hello@example.org" }],
    cc: [],
    subject: "Volunteer scheduling app",
    date: "2026-12-08T14:00:00.000Z",
    snippet: "Could you help us plan shifts?",
    text: "Could you help us plan shifts?",
    remoteContentBlocked: false,
    attachments: [],
    flags: [],
    ...over,
  };
}

export function detail(over: Partial<ConversationDetail> = {}): ConversationDetail {
  const base = summary(over);
  return {
    ...base,
    messages: [message()],
    replyDefaults: { to: [{ address: "priya@example.com", name: "Priya Example" }], cc: [], subject: "Re: Volunteer scheduling app", from: { address: "hello@example.org" } },
    history: [],
    ...over,
  };
}

export function attempt(over: Partial<SendAttemptView> = {}): SendAttemptView {
  return {
    requestKey: "k1",
    status: "accepted",
    mailboxId: "hello",
    conversationId: "c1",
    createdAt: "2026-12-08T15:00:00.000Z",
    updatedAt: "2026-12-08T15:00:00.000Z",
    ...over,
  };
}
