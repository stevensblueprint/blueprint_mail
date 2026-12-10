import { randomUUID } from "node:crypto";
import type { Locator, Page } from "@playwright/test";
import type { SendResponse } from "../src/api/types";
import { callApi, expect, inbound, openConversation, outbox, tag, test, thread } from "./support";

/**
 * Sending and drafts: no unfilled placeholder goes out, a reopened or retried draft never sends twice,
 * edits around a pending send are kept, Send and resolve keeps a newer inbound message in Needs
 * response, and nothing but the phone compose sheet dims the app. Each test drives one moment through
 * the app against the local API and checks the outbox, the stored draft or the page.
 */

type Detail = { id: string; mailboxId: string; messages: { id: string; direction: string; text: string }[]; replyDefaults: { to: unknown[] } };
type Summary = { id: string; mailboxId: string; subject: string; status: string; lastDirection: string };

async function openNew(page: Page) {
  await page.getByRole("button", { name: "New email", exact: true }).first().click();
  const compose = page.getByRole("region", { name: "New email" }).or(page.getByRole("dialog", { name: "New email" }));
  await expect(compose).toBeVisible();
  return compose;
}

async function writeNew(page: Page, subject: string) {
  const compose = await openNew(page);
  const to = compose.getByLabel("To", { exact: true });
  await to.fill("avery@example.org");
  await to.press("Enter");
  await compose.getByPlaceholder("Subject").fill(subject);
  await compose.getByRole("textbox", { name: "Message" }).fill("First version, ready to send.");
  return compose;
}

async function insert(page: Page, compose: Locator, name: string) {
  await compose.getByRole("button", { name: "Insert template" }).click();
  await page.getByRole("combobox", { name: "Search templates" }).fill(name);
  await page.keyboard.press("Enter");
}

async function template(name: string, html: string) {
  expect((await callApi("alice", "POST", "/templates", { name, html })).status).toBe(200);
}

/**
 * Moves the caret to the end of the focused editor, the way a person would. Control+End does that on
 * Windows and Linux, but Chromium on macOS binds nothing to Command+End, so there it's Command+Down.
 * Don't rely on where a click lands: the click point is fixed while the text's width varies with
 * each run's tag, so a click can leave the caret inside the text.
 */
async function caretToEnd(page: Page) {
  await page.keyboard.press(process.platform === "darwin" ? "Meta+ArrowDown" : "Control+End");
}

/** True when a click at the centre of `target` would land on it, not on something covering it. */
function hit(target: Locator) {
  return target.evaluate((el) => {
    const r = el.getBoundingClientRect();
    const at = document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2);
    return Boolean(at && (at === el || el.contains(at)));
  });
}

/** The new-email draft as stored in this browser. */
function storedNew(page: Page) {
  return page.evaluate(() => {
    const key = Object.keys(localStorage).find((k) => k.startsWith("bp-mail:draft:") && k.endsWith(":new"));
    return key ? (JSON.parse(localStorage.getItem(key)!) as { html: string; requestKey: string; to: { address: string }[] }) : undefined;
  });
}

test.describe("no template placeholder reaches the outbox unfilled", () => {
  test("a placeholder split by formatting becomes a chip and blocks Send", async ({ page }) => {
    const id = tag();
    const subject = `Formatted fill-in ${id}`;
    await template(`Bold org ${id}`, "<p>For [<strong>organization</strong>], thanks.</p>");
    await template(`Split marks ${id}`, "<p>Hello <strong>[their</strong> <em>team]</em>, see you soon.</p>");
    let posts = 0;
    await page.route("**/api/compose", async (route) => {
      posts++;
      await route.continue();
    });
    await page.goto("/");
    const compose = await writeNew(page, subject);
    await insert(page, compose, `Bold org ${id}`);
    const org = compose.getByRole("combobox", { name: "Fill in: organization" });
    await expect(org).toBeFocused();
    await expect(compose.getByRole("textbox", { name: "Message" })).toContainText("For");
    await insert(page, compose, `Split marks ${id}`);
    await expect(compose.getByRole("combobox", { name: "Fill in: their team" })).toBeVisible();

    await compose.getByRole("button", { name: "Send", exact: true }).click();
    await expect(compose.getByText("2 fill-ins left")).toBeVisible();
    expect(posts).toBe(0);
    expect(outbox().filter((m) => m.includes(subject))).toHaveLength(0);
  });

  test("placeholder text pasted back in is caught at Send; brackets the member types still send", async ({ page }) => {
    const id = tag();
    const subject = `Pasted fill-in ${id}`;
    await template(`Paste org ${id}`, "<p>For [organization], thanks.</p>");
    let posts = 0;
    await page.route("**/api/compose", async (route) => {
      posts++;
      await route.continue();
    });
    await page.goto("/");
    const compose = await writeNew(page, subject);
    await insert(page, compose, `Paste org ${id}`);
    const chip = compose.getByRole("combobox", { name: "Fill in: organization" });
    await chip.fill("Volunteer Club");
    await chip.press("Enter");
    await expect(chip).toHaveCount(0);
    const editor = compose.getByRole("textbox", { name: "Message" });
    // Paste the template's own placeholder as plain text, and type an unrelated bracket.
    await editor.focus();
    await caretToEnd(page);
    await editor.evaluate((el) => {
      const data = new DataTransfer();
      data.setData("text/plain", " Also for [organization].");
      el.dispatchEvent(new ClipboardEvent("paste", { clipboardData: data, bubbles: true, cancelable: true }));
    });
    await page.keyboard.type(" Budget is [TBD].");
    await expect(editor).toContainText("[organization]");

    await compose.getByRole("button", { name: "Send", exact: true }).click();
    await expect(compose.getByText("1 fill-in left")).toBeVisible();
    expect(posts).toBe(0);
    // The pasted placeholder is a chip again; filling it lets the email go, typed brackets and all.
    const again = compose.getByRole("combobox", { name: "Fill in: organization" });
    await expect(again).toBeFocused();
    await again.fill("Harbor Food Bank");
    await again.press("Enter");
    await compose.getByRole("button", { name: "Send", exact: true }).click();
    await expect(compose).toBeHidden();
    const sent = outbox().filter((m) => m.includes(subject));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("[TBD]");
    expect(sent[0]).not.toContain("[organization]");
  });
});

test("a draft reopened after a send with a rotated key never sends a second copy", async ({ page, allowConsole }) => {
  allowConsole(/422/);
  const subject = `Rotated key ${tag()}`;
  const keys: string[] = [];
  let release!: () => void;
  const hold = new Promise<void>((resolve) => {
    release = resolve;
  });
  let notify!: () => void;
  const responseSent = new Promise<void>((resolve) => {
    notify = resolve;
  });
  await page.route("**/api/compose", async (route) => {
    keys.push((route.request().postDataJSON() as { requestKey: string }).requestKey);
    if (keys.length === 1) {
      await route.fulfill({ status: 422, json: { error: { code: "invalid", message: "Test refusal before a key claim" } } });
    } else if (keys.length === 2) {
      const response = await route.fetch();
      await hold;
      await route.fulfill({ response });
      notify();
    } else {
      await route.continue();
    }
  });
  await page.goto("/");
  const compose = await writeNew(page, subject);
  const send = compose.getByRole("button", { name: "Send", exact: true });
  const editor = compose.getByRole("textbox", { name: "Message" });
  await send.click();
  await expect(compose.getByRole("button", { name: "Try again" })).toBeVisible();
  await editor.fill("Revised version, ready to send.");
  await expect.poll(async () => (await storedNew(page))?.html).toContain("Revised version");
  await send.click();
  try {
    await expect.poll(() => outbox().filter((m) => m.includes(subject)).length).toBe(1);
    expect(keys[1]).not.toBe(keys[0]);
    // The key that went out is the one kept with the draft, before any response.
    expect((await storedNew(page))?.requestKey).toBe(keys[1]);
    await compose.getByRole("button", { name: "Close and keep draft" }).click();
    await expect(compose).toBeHidden();
  } finally {
    release();
  }
  await responseSent;
  // The accepted send clears the draft it came from, even with the composer closed.
  await expect.poll(async () => storedNew(page)).toBeUndefined();
  const reopened = await openNew(page);
  await expect(reopened.getByPlaceholder("Subject")).toHaveValue("");
  await expect(reopened.getByRole("textbox", { name: "Message" })).not.toContainText("Revised version");
  expect(keys).toHaveLength(2);
  expect(outbox().filter((m) => m.includes(subject))).toHaveLength(1);
});

test.describe("Try again and Send anyway send the current draft and obey the fill-in block", () => {
  test("Try again after a refusal", async ({ page, allowConsole }) => {
    allowConsole(/422/);
    const id = tag();
    const name = `Retry wording ${id}`;
    const subject = `Retry current ${id}`;
    await template(name, "<p>Revised version for [organization].</p>");
    const requests: { html: string; requestKey: string }[] = [];
    await page.route("**/api/compose", async (route) => {
      requests.push(route.request().postDataJSON() as { html: string; requestKey: string });
      if (requests.length === 1) await route.fulfill({ status: 422, json: { error: { code: "invalid", message: "Test refusal" } } });
      else await route.continue();
    });
    await page.goto("/");
    const compose = await writeNew(page, subject);
    await compose.getByRole("button", { name: "Send", exact: true }).click();
    await expect(compose.getByRole("button", { name: "Try again" })).toBeVisible();
    await insert(page, compose, name);
    const chip = compose.getByRole("combobox", { name: "Fill in: organization" });
    await expect(chip).toBeVisible();

    await compose.getByRole("button", { name: "Try again" }).click();
    await expect(compose.getByText("1 fill-in left")).toBeVisible();
    await expect(chip).toBeFocused();
    expect(requests).toHaveLength(1);

    await chip.fill("Volunteer Club");
    await chip.press("Enter");
    await compose.getByRole("button", { name: "Try again" }).click();
    await expect(compose).toBeHidden();
    expect(requests).toHaveLength(2);
    expect(requests[1]!.html).toContain("Revised version for Volunteer Club");
    expect(requests[1]!.requestKey).not.toBe(requests[0]!.requestKey);
    const sent = outbox().filter((m) => m.includes(subject));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("Revised version for Volunteer Club");
  });

  test("Send anyway after a newer reply", async ({ page, allowConsole }) => {
    allowConsole(/Failed to load resource: the server responded with a status of 409/);
    const id = tag();
    const subject = `Anyway current ${id}`;
    const name = `Anyway wording ${id}`;
    await template(name, "<p>Thanks from [organization].</p>");
    await inbound({ from: "Drew Example <drew@example.com>", subject, text: "Can we get a mentor?" });
    await page.goto("/");
    await openConversation(page, subject);
    const reply = thread(page).getByRole("region", { name: "Reply" });
    const editor = reply.getByRole("textbox", { name: "Reply" });
    await editor.click();
    await editor.pressSequentially(`Yes, matching opens Monday (${id}).`);

    const list = await callApi<{ conversations: { id: string; mailboxId: string; subject: string }[] }>("bob", "GET", "/conversations?view=all");
    const conv = list.body.conversations.find((c) => c.subject === subject)!;
    const before = await callApi<Detail>("bob", "GET", `/mailboxes/${conv.mailboxId}/conversations/${conv.id}`);
    await callApi("bob", "POST", `/mailboxes/${conv.mailboxId}/conversations/${conv.id}/reply`, {
      requestKey: randomUUID(),
      to: before.body.replyDefaults.to,
      cc: [],
      html: `<p>Bob: forms are attached (${id}).</p>`,
    });
    let posts = 0;
    await page.route("**/api/mailboxes/*/conversations/*/reply", async (route) => {
      posts++;
      await route.continue();
    });

    await reply.getByRole("button", { name: "Send and resolve" }).click();
    const conflict = reply.getByRole("alert").filter({ hasText: "your draft is still here." });
    await expect(conflict).toBeVisible();
    expect(posts).toBe(1);
    await editor.click();
    await caretToEnd(page);
    await insert(page, reply, name);
    const chip = reply.getByRole("combobox", { name: "Fill in: organization" });
    await expect(chip).toBeVisible();
    await conflict.getByRole("button", { name: "Send anyway" }).click();
    await expect(reply.getByText("1 fill-in left")).toBeVisible();
    expect(posts).toBe(1);

    await chip.fill("Blueprint");
    await chip.press("Enter");
    await conflict.getByRole("button", { name: "Send anyway" }).click();
    await expect(reply.getByText("Sent and resolved")).toBeVisible();
    const after = await callApi<Detail>("alice", "GET", `/mailboxes/${conv.mailboxId}/conversations/${conv.id}`);
    const sent = after.body.messages.at(-1)!.text;
    expect(sent).toContain(`Yes, matching opens Monday (${id}).`);
    expect(sent).toContain("Thanks from Blueprint.");
    // The template went in where the caret was, after the typed sentence.
    expect(sent.indexOf("Thanks from Blueprint.")).toBeGreaterThan(sent.indexOf(`(${id}).`));
  });
});

test.describe("edits around a pending send are never lost", () => {
  test("the draft can't change while its send is in flight", async ({ page }) => {
    const subject = `Locked while sending ${tag()}`;
    let release!: () => void;
    const hold = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/compose", async (route) => {
      const response = await route.fetch();
      await hold;
      await route.fulfill({ response });
    });
    await page.goto("/");
    const compose = await writeNew(page, subject);
    await compose.getByRole("button", { name: "Send", exact: true }).click();
    await expect(compose.getByText("Sending", { exact: true })).toBeVisible();
    const editor = compose.getByRole("textbox", { name: "Message" });
    try {
      await expect(editor).toHaveAttribute("contenteditable", "false");
      await expect(compose.getByPlaceholder("Subject")).not.toBeEditable();
      await expect(compose.getByLabel("To", { exact: true })).not.toBeEditable();
      await expect(compose.getByRole("button", { name: "Insert template" })).toBeDisabled();
    } finally {
      release();
    }
    await expect(compose).toBeHidden();
    const sent = outbox().filter((m) => m.includes(subject));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("First version, ready to send.");
  });

  test("edits made while a send is unconfirmed stay as a draft when it turns out sent", async ({ page, allowConsole }) => {
    allowConsole(/503/);
    const subject = `Unconfirmed then edited ${tag()}`;
    let sentKey = "";
    await page.route("**/api/compose", async (route) => {
      sentKey = (route.request().postDataJSON() as { requestKey: string }).requestKey;
      // The API sends it, but the answer is lost on the way back.
      await route.fetch();
      await route.fulfill({ status: 503, json: { error: { code: "unavailable", message: "Test lost response" } } });
    });
    await page.goto("/");
    const compose = await writeNew(page, subject);
    await compose.getByRole("button", { name: "Send", exact: true }).click();
    await expect(compose.getByText("Not confirmed", { exact: true })).toBeVisible();
    const editor = compose.getByRole("textbox", { name: "Message" });
    await editor.focus();
    await caretToEnd(page);
    await page.keyboard.type(" A second thought.");
    // The check finds the first send went out: it's reported, and the later text stays.
    await expect(compose.getByRole("status").filter({ hasText: /^Sent/ })).toHaveText(
      "Sent. Your later changes are still here.",
      { timeout: 10_000 },
    );
    await expect(editor).toContainText("A second thought.");
    await expect.poll(async () => (await storedNew(page))?.html).toContain("A second thought.");
    expect((await storedNew(page))?.requestKey).not.toBe(sentKey);
    const sent = outbox().filter((m) => m.includes(subject));
    expect(sent).toHaveLength(1);
    expect(sent[0]).not.toContain("A second thought.");
  });
});

test("Send and resolve leaves a conversation with a newer inbound message in Needs response", async ({ page, allowConsole }) => {
  allowConsole(/409/);
  const subject = `Status race ${tag()}`;
  const from = "Avery Example <avery@example.org>";
  await inbound({ from, subject, text: "Is the event still on?" });
  await page.goto("/");
  await openConversation(page, subject);
  const reply = thread(page).getByRole("region", { name: "Reply" });
  await reply.getByRole("textbox", { name: "Reply" }).fill("Yes, it is still on.");
  let statusAttempts = 0;
  await page.route("**/api/mailboxes/*/conversations/*/status", async (route) => {
    statusAttempts++;
    if (statusAttempts === 1) {
      // The correspondent's next question lands between the reply and the status change.
      const originalId = outbox()
        .find((mail) => mail.includes(subject))
        ?.match(/^In-Reply-To:\s*(<[^>]+>)/im)?.[1];
      expect(originalId).toBeTruthy();
      const res = await callApi("alice", "POST", "/local-dev/inbound", {
        mailboxId: "hello",
        from,
        subject,
        text: "I have a separate question about accessibility.",
        inReplyTo: originalId,
      });
      expect(res.status).toBe(200);
    }
    await route.continue();
  });
  await reply.getByRole("button", { name: "Send and resolve", exact: true }).click();
  await expect(reply.getByText("Sent. A new message arrived, so it stays in Needs response.")).toBeVisible();
  expect(statusAttempts).toBe(1);
  const all = (await callApi<{ conversations: Summary[] }>("alice", "GET", "/conversations?view=all")).body.conversations;
  const matching = all.filter((c) => c.subject === subject);
  expect(matching).toHaveLength(1);
  expect(matching[0]).toMatchObject({ status: "needs_response", lastDirection: "inbound" });
});

test("closing New email keeps a recipient as the draft", async ({ page }) => {
  await page.goto("/");
  const compose = await openNew(page);
  const to = compose.getByLabel("To", { exact: true });
  await to.fill("avery@example.org");
  await to.press("Enter");
  await expect(compose.getByRole("button", { name: /Remove.*avery@example.org/ })).toBeVisible();
  await compose.getByRole("button", { name: "Close and keep draft" }).click();
  await expect(compose).toBeHidden();
  const reopened = await openNew(page);
  await expect(reopened.getByRole("button", { name: /Remove.*avery@example.org/ })).toBeVisible();
  // Clean up: the next tests start from an empty New email.
  await reopened.getByRole("button", { name: "Discard draft" }).click();
});

test.describe("nothing dims the app outside the phone compose sheet", () => {
  test("phone Details is a page in the app with a way back", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.emulateMedia({ reducedMotion: "reduce" });
    const subject = `Phone details ${tag()}`;
    await inbound({ from: "Avery Example <avery@example.org>", subject, text: "Fictional review message" });
    await page.goto("/");
    await openConversation(page, subject);
    const show = thread(page).getByRole("button", { name: "Show details" });
    await show.click();
    const details = page.getByRole("region", { name: "Details" });
    await expect(details).toBeVisible();
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(page.locator(".sheet-overlay, .bp-scrim")).toHaveCount(0);
    await expect(details.getByRole("button", { name: /^Needs response/ })).toBeFocused();
    await expect(details.getByText("avery@example.org").first()).toBeVisible();
    // It fills the screen; the conversation waits behind it, unchanged.
    const box = (await details.boundingBox())!;
    expect(box.width).toBeCloseTo(390, 0);
    await expect(thread(page).getByRole("heading", { name: subject })).toBeHidden();

    await details.getByRole("button", { name: "Back to conversation" }).click();
    await expect(details).toBeHidden();
    await expect(thread(page).getByRole("heading", { name: subject })).toBeVisible();
    await expect(show).toBeFocused();
    // Escape goes back too.
    await show.click();
    await expect(details).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(details).toBeHidden();
  });

  test("deleting a template asks in its row, without a dialog", async ({ page }) => {
    const name = `Inline delete ${tag()}`;
    await template(name, "<p>Fictional template.</p>");
    await page.emulateMedia({ reducedMotion: "reduce" });
    await page.goto("/settings/templates");
    const more = page.getByRole("button", { name: `More actions for ${name}` });
    await more.click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    const confirm = page.getByRole("group", { name: `Delete “${name}”?` });
    await expect(confirm).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.locator(".bp-scrim")).toHaveCount(0);
    await expect(confirm).toContainText("This deletes it for everyone on the E-Board.");
    await expect(confirm.getByRole("button", { name: "Cancel" })).toBeFocused();
    await confirm.getByRole("button", { name: "Cancel" }).click();
    await expect(confirm).toBeHidden();
    await expect(more).toBeFocused();

    await more.click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    await confirm.getByRole("button", { name: "Delete template" }).click();
    await expect(page.getByRole("button", { name: `Edit ${name}` })).toHaveCount(0);
    const left = (await callApi<{ name: string }[]>("alice", "GET", "/templates")).body;
    expect(left.some((t) => t.name === name)).toBe(false);
  });

  test("deleting a signature asks in its row, without a dialog", async ({ page }) => {
    const name = `Inline signature ${tag()}`;
    expect((await callApi("alice", "POST", "/signatures", { name, html: "<p>Alice</p>", isDefault: false })).status).toBe(200);
    await page.goto("/settings/signatures");
    await page.getByRole("button", { name: `More actions for ${name}` }).click();
    await page.getByRole("menuitem", { name: "Delete", exact: true }).click();
    const confirm = page.getByRole("group", { name: `Delete “${name}”?` });
    await expect(confirm).toBeVisible();
    await expect(page.getByRole("alertdialog")).toHaveCount(0);
    await expect(page.locator(".bp-scrim")).toHaveCount(0);
    await confirm.getByRole("button", { name: "Delete signature" }).click();
    await expect(page.getByRole("button", { name: `Edit ${name}` })).toHaveCount(0);
  });
});

test("on a phone the suggestions leave Send and the toolbar reachable", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const name = `Small viewport ${tag()}`;
  await template(name, "<p>For [organization], thanks.</p>");
  await page.goto("/");
  const compose = await openNew(page);
  await insert(page, compose, name);
  const chip = compose.getByRole("combobox", { name: "Fill in: organization" });
  await expect(chip).toBeFocused();
  const strip = page.getByRole("group", { name: "Which organization?" });
  await expect(strip).toBeVisible();
  for (const control of [
    compose.getByRole("button", { name: "Send", exact: true }),
    compose.getByRole("button", { name: "Insert template" }),
    compose.getByRole("button", { name: "Attach files" }),
  ]) {
    await expect.poll(() => hit(control)).toBe(true);
  }
  // The strip sits right above the toolbar, and the chip stays in view above it.
  const [stripBox, sendBox, chipBox] = await Promise.all([strip.boundingBox(), compose.getByRole("button", { name: "Send", exact: true }).boundingBox(), chip.boundingBox()]);
  expect(stripBox!.y + stripBox!.height).toBeLessThanOrEqual(sendBox!.y);
  expect(chipBox!.y + chipBox!.height).toBeLessThanOrEqual(stripBox!.y);
  await compose.getByRole("button", { name: "Discard draft" }).click();
});

test("renaming a laid-out signature keeps its layout", async ({ page }) => {
  const original = `Laid-out signature ${tag()}`;
  const html =
    '<table cellpadding="0" cellspacing="0" style="border-collapse:collapse"><tr><td style="color:#0068cc"><strong>Avery Event</strong><br>Events Lead</td></tr><tr><td><a href="https://example.org/">example.org</a></td></tr></table>';
  const initial = await callApi<{ id: string; html: string }>("alice", "POST", "/signatures", { name: original, html, isDefault: false });
  expect(initial.status).toBe(200);
  expect(initial.body.html).toContain("<table");
  await page.goto("/settings/signatures");
  await page.getByRole("button", { name: `Edit ${original}` }).click();
  await page.getByRole("textbox", { name: "Name", exact: true }).fill(`${original} renamed`);
  await page.getByRole("button", { name: "Save signature" }).click();
  await expect(page.getByRole("button", { name: `Edit ${original} renamed`, exact: true })).toBeVisible();
  const { body } = await callApi<{ id: string; html: string }[]>("alice", "GET", "/signatures");
  const saved = body.find((s) => s.id === initial.body.id);
  expect(saved?.html).toBe(initial.body.html);
});

test("desktop: a click on Send with a typed chip and its suggestions open sends on the first click", async ({ page }) => {
  const id = tag();
  const subject = `One click ${id}`;
  await template(`One click ${id}`, "<p>For [organization], thanks.</p>");
  await page.goto("/");
  const compose = await writeNew(page, subject);
  await insert(page, compose, `One click ${id}`);
  const chip = compose.getByRole("combobox", { name: "Fill in: organization" });
  await expect(chip).toBeFocused();
  await page.keyboard.type("Volunteer Club");
  await expect(page.getByRole("group", { name: "Which organization?" })).toBeVisible();
  const done = page.waitForResponse((r) => r.url().endsWith("/api/compose"));
  await compose.getByRole("button", { name: "Send", exact: true }).click();
  const result = (await (await done).json()) as SendResponse;
  expect(result.attempt.status).toBeTruthy();
  await expect(compose).toBeHidden();
  const sent = outbox().filter((m) => m.includes(subject));
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain("Volunteer Club");
});
