import { randomUUID } from "node:crypto";
import { callApi, expect, inbound, openConversation, tag, test, thread } from "./support";

type Detail = { id: string; mailboxId: string; messages: { id: string; direction: string; text: string; sentBy?: { name: string } }[]; replyDefaults: { to: unknown[] } };

test("concurrent reply: Bob replies first, Alice sees it, keeps her draft and sends anyway", async ({ page, allowConsole }) => {
  // The refused send is a 409 the app handles; Chrome logs the status line for it.
  allowConsole(/Failed to load resource: the server responded with a status of 409/);
  const t = tag();
  const subject = `Alumni panel availability ${t}`;
  await inbound({ from: "Casey Example <casey@example.com>", subject, text: "Who from Blueprint can join the panel?" });

  await page.goto("/");
  await openConversation(page, subject);
  const reply = thread(page).getByRole("region", { name: "Reply" });
  const editor = reply.getByRole("textbox", { name: "Reply" });
  await editor.click();
  await editor.pressSequentially(`Alice can join the panel (${t}).`);

  // Meanwhile Bob answers through the API.
  const list = await callApi<{ conversations: { id: string; mailboxId: string; subject: string }[] }>("bob", "GET", "/conversations?view=all");
  const conv = list.body.conversations.find((c) => c.subject === subject)!;
  const before = await callApi<Detail>("bob", "GET", `/mailboxes/${conv.mailboxId}/conversations/${conv.id}`);
  const bob = await callApi("bob", "POST", `/mailboxes/${conv.mailboxId}/conversations/${conv.id}/reply`, {
    requestKey: randomUUID(),
    to: before.body.replyDefaults.to,
    cc: [],
    html: `<p>Bob here, I can moderate (${t}).</p>`,
    expectedLatestMessageId: before.body.messages.at(-1)!.id,
  });
  expect(bob.status).toBe(200);

  await reply.getByRole("button", { name: "Send and resolve" }).click();
  const conflict = reply.getByRole("alert").filter({ hasText: "your draft is still here." });
  await expect(conflict).toContainText("Bob Ruiz replied while you were writing. Nothing was sent, and your draft is still here.");
  await expect(conflict.getByRole("article", { name: "Message from Bob Ruiz" })).toContainText(`Bob here, I can moderate (${t}).`);
  await expect(editor).toContainText(`Alice can join the panel (${t}).`);

  // Read the new message: back to the draft, Bob's message is in the thread.
  await conflict.getByRole("button", { name: "Read the new message" }).click();
  await expect(conflict).toBeHidden();
  // Bob's message (HTML, so in its sandboxed frame) is now in the thread, and has focus.
  await expect(thread(page).frameLocator("iframe.mail-frame").last().getByText(`Bob here, I can moderate (${t}).`)).toBeVisible();
  await expect(thread(page).locator("article[data-message-id]:focus")).toContainText("Bob Ruiz");

  // Send again: it is still refused only if something newer arrived; here it goes out.
  await reply.getByRole("button", { name: "Send and resolve" }).click();
  await expect(reply.getByText("Sent and resolved")).toBeVisible();

  const after = await callApi<Detail>("alice", "GET", `/mailboxes/${conv.mailboxId}/conversations/${conv.id}`);
  const outbound = after.body.messages.filter((m) => m.direction === "outbound");
  expect(outbound.map((m) => m.sentBy?.name)).toEqual(["Bob Ruiz", "Alice Ng"]);
});

test("concurrent reply: Send anyway sends the kept draft without the check", async ({ page, allowConsole }) => {
  allowConsole(/Failed to load resource: the server responded with a status of 409/);
  const t = tag();
  const subject = `Mentor matching ${t}`;
  await inbound({ from: "Drew Example <drew@example.com>", subject, text: "Can we get a mentor?" });

  await page.goto("/");
  await openConversation(page, subject);
  const reply = thread(page).getByRole("region", { name: "Reply" });
  const editor = reply.getByRole("textbox", { name: "Reply" });
  await editor.click();
  await editor.pressSequentially(`Yes, matching opens Monday (${t}).`);

  const list = await callApi<{ conversations: { id: string; mailboxId: string; subject: string }[] }>("bob", "GET", "/conversations?view=all");
  const conv = list.body.conversations.find((c) => c.subject === subject)!;
  const before = await callApi<Detail>("bob", "GET", `/mailboxes/${conv.mailboxId}/conversations/${conv.id}`);
  await callApi("bob", "POST", `/mailboxes/${conv.mailboxId}/conversations/${conv.id}/reply`, {
    requestKey: randomUUID(),
    to: before.body.replyDefaults.to,
    cc: [],
    html: `<p>Bob: forms are attached (${t}).</p>`,
  });

  await reply.getByRole("button", { name: "Send and resolve" }).click();
  const conflict = reply.getByRole("alert").filter({ hasText: "your draft is still here." });
  await expect(conflict).toBeVisible();
  await conflict.getByRole("button", { name: "Send anyway" }).click();
  await expect(reply.getByText("Sent and resolved")).toBeVisible();

  const after = await callApi<Detail>("alice", "GET", `/mailboxes/${conv.mailboxId}/conversations/${conv.id}`);
  expect(after.body.messages.filter((m) => m.direction === "outbound")).toHaveLength(2);
  expect(after.body.messages.at(-1)!.text).toContain(`Yes, matching opens Monday (${t}).`);
});
