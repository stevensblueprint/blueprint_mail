import { randomUUID } from "node:crypto";
import { callApi, expect, inbound, outbox } from "./support";

/**
 * Large mail for the paging and shortened-message flows, made through the local API alone. The
 * mail service returns the newest messages that fit about 5 MB and cuts any message over 1 MB, so
 * these bodies are sized against those limits. Fictional senders only.
 */

type Summary = { id: string; mailboxId: string; subject: string };
type Detail = { replyDefaults: { to: unknown[] } };

/** Characters per big message: five fit one conversation response, six don't. */
export const BIG_MESSAGE_CHARS = 920_000;
/** Over the 1 MB a single message may take, so it comes back shortened. */
export const OVERSIZED_CHARS = 1_200_000;

/** A plain-text body of about `chars` characters whose first line is `first`. */
export function body(first: string, chars: number): string {
  const lines = [first, ""];
  let size = first.length + 1;
  for (let i = 1; size < chars; i++) {
    const line = `Shift ${i}: the Hoboken pantry table needs two volunteers from 9:00 to 11:00, and a driver for the 11:30 pickup at the community garden.`;
    lines.push(line);
    size += line.length + 1;
  }
  return lines.join("\n");
}

async function conversationBySubject(subject: string): Promise<Summary> {
  const list = await callApi<{ conversations: Summary[] }>("alice", "GET", "/conversations?view=all&limit=100");
  const conv = list.body.conversations.find((c) => c.subject === subject);
  expect(conv, `conversation "${subject}"`).toBeTruthy();
  return conv!;
}

/**
 * One conversation of `big` large messages after a short opener and a reply: with 11 big ones the
 * app opens on the newest five and loads two pages of older messages, 13 messages in all. Replies
 * thread on the opener's Message-ID, read from the reply the local API wrote to its outbox.
 */
export async function longConversation(subject: string, big = 11): Promise<Summary> {
  const from = "Marisol Example <marisol@example.org>";
  await inbound({ from, subject, text: "Here is the pantry volunteer log, one part per email." });
  const conv = await conversationBySubject(subject);
  const d = await callApi<Detail>("bob", "GET", `/mailboxes/${conv.mailboxId}/conversations/${conv.id}`);
  const sent = await callApi("bob", "POST", `/mailboxes/${conv.mailboxId}/conversations/${conv.id}/reply`, {
    requestKey: randomUUID(),
    to: d.body.replyDefaults.to,
    cc: [],
    html: "<p>Thanks, Marisol. Send the parts when they’re ready.</p>",
  });
  expect(sent.status, "seed reply accepted").toBe(200);
  const openerId = outbox()
    .find((mail) => mail.includes(subject))
    ?.match(/^In-Reply-To:\s*(<[^>]+>)/im)?.[1];
  expect(openerId, "opener Message-ID").toBeTruthy();
  for (let part = 1; part <= big; part++) {
    const res = await callApi("alice", "POST", "/local-dev/inbound", {
      mailboxId: conv.mailboxId,
      from,
      subject: `Re: ${subject}`,
      text: body(`Part ${part} of ${big} of the pantry volunteer log.`, BIG_MESSAGE_CHARS),
      inReplyTo: openerId,
    });
    expect(res.status, `part ${part} delivered`).toBe(200);
  }
  return conv;
}

/** One conversation whose only message is too large to return whole. */
export async function oversizedMessage(subject: string): Promise<Summary> {
  await inbound({
    from: "Theo Example <theo@example.com>",
    subject,
    text: body("The full sign-up export for the spring tutoring program is below.", OVERSIZED_CHARS),
  });
  return conversationBySubject(subject);
}

/**
 * Delivers one of the mail service's named shapes (lambda/mail-function/src/local/shapes.ts) to
 * hello@: replies with quoted history, forwards, invitations, a newsletter and so on. `tag` is added
 * to each subject (or, for an empty subject, to the body). Returns the subjects delivered.
 */
export async function shape(name: string, extra: Record<string, unknown> = {}): Promise<string[]> {
  const res = await callApi<{ subjects: string[] }>("alice", "POST", "/local-dev/inbound-shape", { mailboxId: "hello", shape: name, ...extra });
  expect(res.status, `shape ${name} delivered`).toBe(200);
  return res.body.subjects;
}
