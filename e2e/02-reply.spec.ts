import { callApi, expect, inbound, openConversation, outbox, tag, test, thread } from "./support";

type Detail = { messages: { direction: string; html?: string; text: string }[]; status: string };

test("reply with formatting, a template and a signature; it shows in the thread and in the API", async ({ page }) => {
  const t = tag();
  const subject = `Website refresh question ${t}`;
  await inbound({ from: "Sam Example <sam@example.org>", subject, text: "Can Blueprint help us update our site?" });
  const template = await callApi<{ id: string }>("alice", "POST", "/templates", { name: `Intake reply ${t}`, html: `<p>Our intake form is the first step (${t}).</p>` });
  expect(template.status).toBe(200);
  const signatures = await callApi<{ name: string; html: string; isDefault: boolean }[]>("alice", "GET", "/signatures");
  const signature = signatures.body.find((s) => s.isDefault);
  expect(signature, "alice has a default signature in the seed").toBeTruthy();

  await page.goto("/");
  await openConversation(page, subject);
  const reply = thread(page).getByRole("region", { name: "Reply" });
  const editor = reply.getByRole("textbox", { name: "Reply" });
  await editor.click();
  await editor.pressSequentially("Thanks for asking. ");

  await reply.getByRole("button", { name: "Show formatting" }).click();
  await reply.getByRole("button", { name: "Bold" }).click();
  await editor.pressSequentially("We can help");
  await reply.getByRole("button", { name: "Bold" }).click();
  await editor.pressSequentially(".");
  await editor.press("Enter");

  // A template, found by typing in the picker (focus starts in its search box).
  await reply.getByRole("button", { name: "Insert template" }).click();
  await page.keyboard.type(`Intake reply ${t}`);
  await page.keyboard.press("Enter");
  await expect(editor).toContainText(`Our intake form is the first step (${t}).`);

  await reply.getByRole("button", { name: "Choose signature" }).click();
  await page.getByRole("menuitemradio", { name: new RegExp(signature!.name.replace(/[()]/g, "\\$&")) }).click();

  await reply.getByRole("button", { name: "Send and resolve" }).click();
  await expect(reply.getByText("Sent and resolved")).toBeVisible();
  await expect(editor).not.toContainText("Thanks for asking");

  await expect(thread(page).getByRole("button", { name: /^Status: Resolved/ })).toBeVisible();
  const frame = thread(page).frameLocator("iframe.mail-frame").last();
  await expect(frame.locator("strong", { hasText: "We can help" })).toBeVisible();
  await expect(frame.getByText(`Our intake form is the first step (${t}).`)).toBeVisible();

  // In the API: the stored message has the formatting, template and signature.
  const list = await callApi<{ conversations: { id: string; mailboxId: string; subject: string }[] }>("alice", "GET", "/conversations?view=all");
  const conv = list.body.conversations.find((c) => c.subject === subject);
  expect(conv).toBeTruthy();
  const detail = await callApi<Detail>("alice", "GET", `/mailboxes/${conv!.mailboxId}/conversations/${conv!.id}`);
  expect(detail.body.status).toBe("resolved");
  const sent = detail.body.messages.at(-1)!;
  expect(sent.direction).toBe("outbound");
  expect(sent.html).toContain("<strong>We can help</strong>");
  expect(sent.text).toContain(`Our intake form is the first step (${t}).`);
  const sigText = signature!.html.replace(/<[^>]+>/g, " ").replace(/\s+/g, " ").trim().split(" ")[0]!;
  expect(sent.text).toContain(sigText);

  // In the local outbox: one message to the sender, nothing sent for real.
  const mime = outbox().filter((m) => m.includes(subject));
  expect(mime).toHaveLength(1);
  expect(mime[0]).toMatch(/^To: .*sam@example\.org/m);
});
