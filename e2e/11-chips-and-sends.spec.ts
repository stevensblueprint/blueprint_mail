import type { Locator, Page } from "@playwright/test";
import { callApi, expect, inbound, openConversation, outbox, tag, test, thread } from "./support";

/**
 * Fill-in chips and sends: a chip keeps its focus and text through a phone keyboard, a typed link is
 * checked, suggestions stay on screen and off the toolbar, Send waits for an attachment being read,
 * the toolbar locks during a send, and Send and resolve never resolves over a newer inbound message.
 * Each test drives one moment through the app against the local API. Download original (same tab,
 * as Safari needs) is pinned in 10-long.spec.ts.
 */

type Summary = { subject: string; status: string; lastDirection: string };

const FROM = "Avery Example <avery@example.org>";
const NEWER_NOTE = "Sent. A new message arrived, so it stays in Needs response.";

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

/** A promise the test resolves when it chooses. */
function gate() {
  let release!: () => void;
  const promise = new Promise<void>((resolve) => {
    release = resolve;
  });
  return { release, promise };
}

/** The correspondent writes again, in the same conversation as `subject`. */
async function followUp(subject: string, text: string) {
  const inReplyTo = outbox()
    .find((mail) => mail.includes(subject))
    ?.match(/^In-Reply-To:\s*(<[^>]+>)/im)?.[1];
  expect(inReplyTo).toBeTruthy();
  const res = await callApi("alice", "POST", "/local-dev/inbound", { mailboxId: "hello", from: FROM, subject, text, inReplyTo });
  expect(res.status).toBe(200);
}

async function stored(subject: string): Promise<Summary | undefined> {
  const all = (await callApi<{ conversations: Summary[] }>("alice", "GET", "/conversations?view=all")).body.conversations;
  return all.find((c) => c.subject === subject);
}

/** Opens or closes a simulated on-screen keyboard: the visual viewport loses `px` at the bottom. */
async function keyboard(page: Page, px: number) {
  await page.evaluate((cut) => {
    const vv = window.visualViewport!;
    const full = window.innerHeight;
    Object.defineProperty(vv, "height", { configurable: true, get: () => full - cut });
    vv.dispatchEvent(new Event("resize"));
  }, px);
}

test("a phone keyboard opening and closing keeps the focused chip, its caret and its text", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const name = `Phone keyboard ${tag()}`;
  await template(name, "<p>We’ll meet with [organization] soon.</p>");
  await page.goto("/");
  const compose = await openNew(page);
  await insert(page, compose, name);
  const chip = compose.getByRole("combobox", { name: "Fill in: organization" });
  await expect(chip).toBeFocused();
  await expect(page.locator('.fi-pop[data-layout="dock"]')).toBeVisible();
  await page.keyboard.type("Volun");
  await chip.evaluate((el) => {
    (el as HTMLElement).dataset.marked = "";
  });

  await keyboard(page, 310);
  await expect(page.locator('.fi-pop[data-layout="strip"]')).toBeVisible();
  await expect(page.locator('.fi-pop[data-layout="dock"]')).toHaveCount(0);
  // The same input, still focused (so a real keyboard stays up), with what was typed.
  expect(await chip.evaluate((el) => "marked" in (el as HTMLElement).dataset && document.activeElement === el)).toBe(true);
  await expect(chip).toHaveValue("Volun");
  await page.keyboard.type("teer Club");
  await expect(chip).toHaveValue("Volunteer Club");

  await keyboard(page, 0);
  await expect(page.locator('.fi-pop[data-layout="dock"]')).toBeVisible();
  expect(await chip.evaluate((el) => "marked" in (el as HTMLElement).dataset && document.activeElement === el)).toBe(true);
  await expect(chip).toHaveValue("Volunteer Club");
  await page.keyboard.press("Enter");
  await expect(compose.getByRole("textbox", { name: "Message" })).toContainText("We’ll meet with Volunteer Club soon.");
  await compose.getByRole("button", { name: "Discard draft" }).click();
});

test.describe("Send and resolve never resolves a conversation whose latest message is a new inbound one", () => {
  test("when the response was lost and the poll finds it sent", async ({ page, allowConsole }) => {
    allowConsole(/503/);
    const subject = `Lost response ${tag()}`;
    await inbound({ from: FROM, subject, text: "Is the event still on?" });
    await page.goto("/");
    await openConversation(page, subject);
    const reply = thread(page).getByRole("region", { name: "Reply" });
    await reply.getByRole("textbox", { name: "Reply" }).fill("Yes, it is still on.");
    let statusCalls = 0;
    await page.route("**/api/mailboxes/*/conversations/*/status", async (route) => {
      statusCalls++;
      await route.continue();
    });
    await page.route("**/api/mailboxes/*/conversations/*/reply", async (route) => {
      const sent = await route.fetch();
      expect(sent.status()).toBe(200);
      // Their next question arrives, and the reply's answer never reaches the browser.
      await followUp(subject, "Follow-up: is there step-free access?");
      await route.fulfill({ status: 503, json: { error: { code: "internal", message: "lost" } } });
    });
    await reply.getByRole("button", { name: "Send and resolve", exact: true }).click();
    await expect(reply.getByText(NEWER_NOTE)).toBeVisible({ timeout: 15_000 });
    expect(statusCalls).toBe(0);
    expect(await stored(subject)).toMatchObject({ status: "needs_response", lastDirection: "inbound" });
  });

  test("when a same-key retry after reopening returns the earlier send", async ({ page, allowConsole }) => {
    allowConsole(/503/);
    const subject = `Retry after reopen ${tag()}`;
    await inbound({ from: FROM, subject, text: "Is the event still on?" });
    await page.goto("/");
    await openConversation(page, subject);
    const url = page.url();
    const reply = () => thread(page).getByRole("region", { name: "Reply" });
    await reply().getByRole("textbox", { name: "Reply" }).fill("Yes, confirmed.");
    const accepted = gate();
    const release = gate();
    const keys: string[] = [];
    await page.route("**/api/mailboxes/*/conversations/*/reply", async (route) => {
      keys.push((route.request().postDataJSON() as { requestKey: string }).requestKey);
      if (keys.length !== 1) return route.continue();
      const res = await route.fetch();
      expect(res.status()).toBe(200);
      accepted.release();
      await release.promise;
      await route.fulfill({ status: 503, json: { error: { code: "internal", message: "lost" } } }).catch(() => undefined);
    });
    await reply().getByRole("button", { name: "Send and resolve", exact: true }).click();
    try {
      await accepted.promise;
      // The member leaves mid-send; their correspondent writes again meanwhile.
      await page.goto("/");
      await followUp(subject, "A new question after your reply.");
    } finally {
      release.release();
    }
    await page.goto(url);
    await expect(reply().getByRole("textbox", { name: "Reply" })).toContainText("Yes, confirmed.");
    await reply().getByRole("button", { name: "Send and resolve", exact: true }).click();
    await expect(reply().getByText(NEWER_NOTE)).toBeVisible();
    expect(keys).toHaveLength(2);
    expect(keys[1]).toBe(keys[0]);
    expect(outbox().filter((m) => m.includes("Yes, confirmed."))).toHaveLength(1);
    expect(await stored(subject)).toMatchObject({ status: "needs_response", lastDirection: "inbound" });
  });

  test("when a new message arrived while the reply was going out", async ({ page }) => {
    const subject = `Arrived mid-send ${tag()}`;
    await inbound({ from: FROM, subject, text: "Question one?" });
    await page.goto("/");
    await openConversation(page, subject);
    const reply = thread(page).getByRole("region", { name: "Reply" });
    await reply.getByRole("textbox", { name: "Reply" }).fill("Answer one.");
    let statusCalls = 0;
    await page.route("**/api/mailboxes/*/conversations/*/status", async (route) => {
      statusCalls++;
      await route.continue();
    });
    await page.route("**/api/mailboxes/*/conversations/*/reply", async (route) => {
      const res = await route.fetch();
      const json = (await res.json()) as { attempt: unknown };
      // The API answers with the conversation as stored: the question that landed during the send is last.
      await followUp(subject, "Question two, sent while you were replying.");
      await route.fulfill({ status: 200, json: { attempt: json.attempt, conversation: await stored(subject) } });
    });
    await reply.getByRole("button", { name: "Send and resolve", exact: true }).click();
    await expect(reply.getByText(NEWER_NOTE)).toBeVisible();
    expect(statusCalls).toBe(0);
    expect(await stored(subject)).toMatchObject({ status: "needs_response", lastDirection: "inbound" });
  });
});

test.describe("a link typed into a chip", () => {
  test("counts as filled in when Send is clicked", async ({ page }) => {
    const id = tag();
    const name = `Booking link ${id}`;
    const subject = `Book a time ${id}`;
    await template(name, "<p>Book a time here: [link]</p>");
    await page.goto("/");
    const compose = await writeNew(page, subject);
    await insert(page, compose, name);
    const chip = compose.getByRole("combobox", { name: "Fill in: link" });
    await expect(chip).toBeFocused();
    await chip.fill("https://cal.example.org/alice");
    await compose.getByRole("button", { name: "Send", exact: true }).click();
    await expect(compose).toBeHidden();
    const sent = outbox().filter((m) => m.includes(subject));
    expect(sent).toHaveLength(1);
    expect(sent[0]).toContain("https://cal.example.org/alice");
  });

  test("that isn’t usable still blocks Send and says why", async ({ page }) => {
    const id = tag();
    const name = `Plain link ${id}`;
    const subject = `Plain link ${id}`;
    await template(name, "<p>Book a time here: [link]</p>");
    await page.goto("/");
    const compose = await writeNew(page, subject);
    await insert(page, compose, name);
    const chip = compose.getByRole("combobox", { name: "Fill in: link" });
    await expect(chip).toBeFocused();
    await chip.fill("http://cal.example.org/alice");
    let posts = 0;
    await page.route("**/api/compose", async (route) => {
      posts++;
      await route.continue();
    });
    await compose.getByRole("button", { name: "Send", exact: true }).click();
    await expect(compose.getByText("1 fill-in left")).toBeVisible();
    await expect(chip).toBeFocused();
    await expect(chip).toHaveValue("http://cal.example.org/alice");
    await expect(page.locator(".fi-error")).toHaveText("Use a link that starts with https://.");
    expect(posts).toBe(0);
    await compose.getByRole("button", { name: "Discard draft" }).click();
  });
});

test("Send waits for an attachment that is still being read", async ({ page }) => {
  const subject = `Slow attachment ${tag()}`;
  await page.goto("/");
  const compose = await writeNew(page, subject);
  await compose.getByRole("textbox", { name: "Message" }).fill("The budget is attached.");
  // Hold the file read until the test lets it finish.
  await page.evaluate(() => {
    const read = FileReader.prototype.readAsDataURL;
    FileReader.prototype.readAsDataURL = function (blob: Blob) {
      window.addEventListener("test:release-file", () => read.call(this, blob), { once: true });
      document.body.dataset.readStarted = "";
    };
  });
  await compose.locator("input[type=file]").setInputFiles({ name: "budget.txt", mimeType: "text/plain", buffer: Buffer.from("Fictional budget") });
  await expect(page.locator("body")).toHaveAttribute("data-read-started", "");
  const send = compose.getByRole("button", { name: "Send", exact: true });
  await expect(send).toBeDisabled();
  await expect(compose.getByText("Adding attachment…")).toBeVisible();
  let posts = 0;
  page.on("request", (r) => {
    if (r.url().endsWith("/api/compose")) posts++;
  });
  // The shortcut doesn't send it either.
  await compose.getByRole("textbox", { name: "Message" }).press("ControlOrMeta+Enter");
  expect(posts).toBe(0);

  await page.evaluate(() => window.dispatchEvent(new Event("test:release-file")));
  await expect(compose.getByText("budget.txt")).toBeVisible();
  await expect(send).toBeEnabled();
  const request = page.waitForRequest((r) => r.url().endsWith("/api/compose"));
  await send.click();
  const payload = (await request).postDataJSON() as { attachments?: { filename: string }[] };
  expect(payload.attachments?.map((a) => a.filename)).toEqual(["budget.txt"]);
  await expect(compose).toBeHidden();
});

test("the formatting toolbar is locked while a send is in flight", async ({ page }) => {
  const subject = `Toolbar lock ${tag()}`;
  const started = gate();
  const release = gate();
  await page.route("**/api/compose", async (route) => {
    started.release();
    await release.promise;
    await route.continue();
  });
  await page.goto("/");
  const compose = await writeNew(page, subject);
  const editor = compose.getByRole("textbox", { name: "Message" });
  await editor.fill("Plain text body.");
  await compose.getByRole("button", { name: "Show formatting" }).click();
  const toolbar = compose.getByRole("toolbar", { name: "Formatting" });
  await expect(toolbar.getByRole("button", { name: "Link", exact: true })).toBeEnabled();
  await compose.getByRole("button", { name: "Send", exact: true }).click();
  await started.promise;
  try {
    await expect(editor).toHaveAttribute("contenteditable", "false");
    for (const label of ["Bold", "Link", "Clear formatting"]) await expect(toolbar.getByRole("button", { name: label, exact: true })).toBeDisabled();
  } finally {
    release.release();
  }
  // Nothing changed while it was sending, so the composer closes (later edits would keep it open).
  await expect(compose).toBeHidden();
  expect(outbox().filter((m) => m.includes(subject))).toHaveLength(1);
});

test("in a one-line reply box, suggestions stay above the chip, on screen and off the toolbar", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const id = tag();
  const subject = `Short reply ${id}`;
  const name = `Short reply template ${id}`;
  await inbound({ from: "Priya Raman <priya@harbor-food-bank.example.org>", subject, text: "When can we talk?" });
  await template(name, "<p>Let’s meet [day and time] using [link].</p>");
  // No booking link saved (07-profile saves one), so a typed link offers to save it: the tallest suggestions.
  expect((await callApi("alice", "PUT", "/me/profile", { bookingLink: null })).status).toBe(200);
  await page.goto("/");
  await openConversation(page, subject);
  const reply = thread(page).getByRole("region", { name: "Reply" });
  await reply.getByRole("textbox", { name: "Reply" }).click();
  // No signature, so the reply box is as short as it gets, at the bottom of the window.
  await reply.getByRole("button", { name: "Choose signature" }).click();
  await page.getByRole("menuitemradio", { name: "No signature" }).click();
  await insert(page, reply, name);

  const geometry = () =>
    page.evaluate(() => {
      const c = document.querySelector(".fi-input:focus")!.getBoundingClientRect();
      const pop = document.querySelector(".fi-pop[data-layout=float]")!;
      const p = pop.getBoundingClientRect();
      const footer = document.querySelector(".cmp-reply .cmp-footer")!.getBoundingClientRect();
      return {
        side: pop.getAttribute("data-side"),
        onScreen: p.top >= 0 && p.left >= 0 && p.right <= innerWidth && p.bottom <= innerHeight,
        coversChip: !(p.bottom <= c.top || p.top >= c.bottom || p.right <= c.left || p.left >= c.right),
        coversToolbar: !(p.bottom <= footer.top || p.top >= footer.bottom || p.right <= footer.left || p.left >= footer.right),
      };
    });
  const expected = { side: "top", onScreen: true, coversChip: false, coversToolbar: false };

  await expect(reply.getByRole("combobox", { name: "Fill in: day and time" })).toBeFocused();
  await expect(page.locator(".fi-pop[data-layout=float]")).toBeVisible();
  // The popover is placed again a frame after it changes size, so wait for it to settle.
  await expect.poll(geometry).toEqual(expected);

  // The link's suggestions grow a "Save as my booking link" row once a link is typed.
  const link = reply.getByRole("combobox", { name: "Fill in: link" });
  await link.click();
  await link.fill("https://cal.example.org/alice");
  await expect(page.locator(".fi-pop input[type=checkbox]")).toBeVisible();
  await expect.poll(geometry).toEqual(expected);
  await reply.getByRole("button", { name: "Discard draft" }).click();
});

test("a desktop chip scrolled out of the reply's text takes its suggestions with it", async ({ page }) => {
  await page.setViewportSize({ width: 820, height: 650 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const subject = `Scrolled reply ${tag()}`;
  await inbound({ from: FROM, subject, text: "Can you confirm?" });
  await template(subject, `<p>For [organization], hello.</p>${"<p>A long draft line.</p>".repeat(45)}`);
  await page.goto("/");
  await openConversation(page, subject);
  const reply = thread(page).getByRole("region", { name: "Reply" });
  await reply.getByRole("textbox", { name: "Reply" }).click();
  await insert(page, reply, subject);
  const chip = reply.getByRole("combobox", { name: "Fill in: organization" });
  await expect(chip).toBeFocused();
  const panel = page.locator(".fi-pop[data-layout=float]");
  await expect(panel).toBeVisible();
  const body = reply.locator(".cmp-body");
  await body.evaluate((el) => {
    el.scrollTop = el.scrollHeight;
  });
  await expect(panel).toBeHidden();
  await expect(chip).toBeFocused();
  await body.evaluate((el) => {
    el.scrollTop = 0;
  });
  await expect(panel).toBeVisible();
  await reply.getByRole("button", { name: "Discard draft" }).click();
});
