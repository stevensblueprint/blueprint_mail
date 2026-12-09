import type { Page } from "@playwright/test";
import { expect, openConversation, tag, test, thread } from "./support";
import { longConversation, oversizedMessage } from "./seeds";

/**
 * Conversations larger than one API response: older messages load a page at a time above the
 * newest ones, and a message over 1 MB shows shortened with a way to download the original.
 */

// Seeding sends about 12 MB of mail through the local API.
test.describe.configure({ timeout: 120_000 });

const messageRows = (page: Page) => thread(page).locator("ol.messages > li[data-key]:not(.messages-event)");

/** Where an item sits inside the scrolling conversation, in CSS pixels from its top edge. */
async function offsetIn(page: Page, part: string): Promise<{ top: number; scrollTop: number }> {
  return page.evaluate((text) => {
    const scroller = document.querySelector<HTMLElement>(".thread-scroll")!;
    const li = [...scroller.querySelectorAll<HTMLElement>("ol.messages > li")].find((el) => el.textContent?.includes(text))!;
    return { top: li.getBoundingClientRect().top - scroller.getBoundingClientRect().top, scrollTop: scroller.scrollTop };
  }, part);
}

test.describe("a long conversation", () => {
  let subject = "";
  test.beforeAll(async () => {
    subject = `Pantry volunteer log ${tag()}`;
    await longConversation(subject);
  });

  test("loads older messages a page at a time, keeps the reader's place, then marks the start", async ({ page }) => {
    await page.goto("/");
    await openConversation(page, subject);
    const main = thread(page);
    await expect(messageRows(page)).toHaveCount(5, { timeout: 20_000 });
    const loadOlder = main.getByRole("button", { name: "Load older messages" });
    await expect(loadOlder).toBeVisible();
    await expect(main.getByText("Start of the conversation", { exact: true })).toHaveCount(0);

    // The reader is at the top, looking at the oldest message shown (part 7).
    await page.evaluate(() => {
      document.querySelector<HTMLElement>(".thread-scroll")!.scrollTop = 0;
    });
    const before = await offsetIn(page, "Part 7 of 11");
    await loadOlder.click();
    await expect(messageRows(page)).toHaveCount(10, { timeout: 20_000 });
    const after = await offsetIn(page, "Part 7 of 11");
    expect(Math.abs(after.top - before.top), "part 7 stays where it was").toBeLessThanOrEqual(1);
    expect(after.scrollTop, "the older messages went in above, out of view").toBeGreaterThan(before.scrollTop + 100);
    await expect(page.getByRole("status").filter({ hasText: "Loaded 5 older messages." })).toBeAttached();
    await expect(loadOlder).toBeFocused();

    // The second page reaches the opener: the control gives way to the start of the conversation.
    // This time the reader isn't at the very top (where the browser's own scroll anchoring is off),
    // so both kinds of anchoring could act: the place must still hold exactly.
    await page.evaluate(() => {
      const scroller = document.querySelector<HTMLElement>(".thread-scroll")!;
      const button = scroller.querySelector<HTMLElement>(".thread-older button")!;
      scroller.scrollTop += button.getBoundingClientRect().top - scroller.getBoundingClientRect().top - 2;
    });
    const second = await offsetIn(page, "Part 2 of 11");
    expect(second.scrollTop).toBeGreaterThan(0);
    await loadOlder.click();
    await expect(messageRows(page)).toHaveCount(13, { timeout: 20_000 });
    expect(Math.abs((await offsetIn(page, "Part 2 of 11")).top - second.top), "part 2 stays where it was").toBeLessThanOrEqual(1);
    await expect(main.getByText("Start of the conversation", { exact: true })).toBeAttached();
    await expect(loadOlder).toHaveCount(0);
    await expect(page.getByRole("status").filter({ hasText: "Loaded 3 older messages. This is the start of the conversation." })).toBeAttached();
    await expect(messageRows(page).first()).toContainText("Here is the pantry volunteer log");
    // Focus moves to the first message rather than dropping to the page.
    await expect(messageRows(page).first().getByRole("button").first()).toBeFocused();

    // A status change shows at once and refetches the conversation; the older messages stay.
    await main.getByRole("button", { name: /^Status: Needs response/ }).click();
    await page.getByRole("menuitem", { name: "Waiting" }).click();
    await expect(main.getByRole("button", { name: /^Status: Waiting/ })).toBeVisible();
    await expect(page.getByRole("status").filter({ hasText: "Status changed to Waiting." })).toBeAttached();
    await expect(main.getByRole("button", { name: /^Status: Waiting/ })).toBeEnabled();
    await expect(messageRows(page)).toHaveCount(13);
    await expect(main.getByText("Start of the conversation", { exact: true })).toBeAttached();
  });

  test("a page that fails to load says so, and Try again loads it", async ({ page, allowConsole }) => {
    allowConsole(/status of 503/);
    let failing = true;
    let calls = 0;
    await page.route("**/api/mailboxes/*/conversations/*/messages?before=*", async (route) => {
      calls++;
      if (failing) {
        await route.fulfill({ status: 503, contentType: "application/json", body: JSON.stringify({ error: { code: "mailbox_unavailable", message: "The mail service is busy. Try again in a moment." } }) });
      } else {
        await route.continue();
      }
    });
    await page.goto("/");
    await openConversation(page, subject);
    const main = thread(page);
    await expect(messageRows(page)).toHaveCount(5, { timeout: 20_000 });
    await main.getByRole("button", { name: "Load older messages" }).click();
    const alert = main.getByRole("alert").filter({ hasText: "Couldn’t load older messages." });
    // Two automatic retries for a 5xx come first.
    await expect(alert).toBeVisible({ timeout: 15_000 });
    await expect(alert).toContainText("The mail service is busy.");
    expect(calls).toBe(3);
    const retry = main.getByRole("button", { name: "Try again" });
    // The same button, so focus stayed on it.
    await expect(retry).toBeFocused();
    await expect(messageRows(page)).toHaveCount(5);

    failing = false;
    await retry.click();
    await expect(messageRows(page)).toHaveCount(10, { timeout: 20_000 });
    await expect(alert).toHaveCount(0);
    await expect(main.getByRole("button", { name: "Load older messages" })).toBeVisible();
  });
});

test.describe("a message too large to show in full", () => {
  let subject = "";
  test.beforeAll(async () => {
    subject = `Tutoring sign-up export ${tag()}`;
    await oversizedMessage(subject);
  });

  /**
   * The app as it was before a click: its address and the conversation's heading. A download must
   * leave both as they were, and open no other page.
   */
  async function stillTheApp(page: Page, url: string, popups: Page[]) {
    expect(page.url()).toBe(url);
    await expect(thread(page).getByRole("heading", { name: subject })).toBeVisible();
    expect(popups, "no new tab or window").toEqual([]);
    expect(page.context().pages()).toEqual([page]);
  }

  test("shows its text with a note, and downloads the original in this tab only when asked, every time", async ({ page }) => {
    const originals: string[] = [];
    const referrers: (string | undefined)[] = [];
    page.on("request", (r) => {
      const { pathname } = new URL(r.url());
      if (/\/messages\/[^/]+\/original$/.test(pathname)) originals.push(r.url());
      if (pathname === "/local-dev/download") void r.allHeaders().then((h) => referrers.push(h.referer));
    });
    const popups: Page[] = [];
    page.on("popup", (p) => popups.push(p));
    await page.goto("/");
    await openConversation(page, subject);
    const url = page.url();
    const main = thread(page);
    await expect(main.getByText("This message is too long to show in full.")).toBeVisible({ timeout: 20_000 });
    await expect(main.getByText("The full sign-up export for the spring tutoring program is below.")).toBeVisible();
    const download = main.getByRole("button", { name: "Download original" });
    await expect(download).toBeVisible();
    expect(originals, "no link is fetched before the click").toHaveLength(0);

    for (const n of [1, 2]) {
      const file = page.waitForEvent("download");
      await download.click();
      // The download starts from the app's own tab, which stays the app.
      const got = await file;
      expect(got.suggestedFilename()).toBe("message.eml");
      expect(await got.failure()).toBeNull();
      expect(originals, "a fresh link for every click").toHaveLength(n);
      await stillTheApp(page, url, popups);
      await expect(download).toBeEnabled();
    }
    // The link is presigned: the app's address is never sent with it.
    await expect.poll(() => referrers.length).toBe(2);
    expect(referrers).toEqual([undefined, undefined]);
  });

  test("says plainly when the original is refused, and stays put", async ({ page, allowConsole }) => {
    allowConsole(/status of 403/);
    await page.route("**/api/mailboxes/*/conversations/*/messages/*/original", (route) =>
      route.fulfill({
        status: 403,
        contentType: "application/json",
        body: JSON.stringify({ error: { code: "forbidden", message: "Attachments on messages flagged as spam are blocked." } }),
      }),
    );
    const popups: Page[] = [];
    page.on("popup", (p) => popups.push(p));
    await page.goto("/");
    await openConversation(page, subject);
    const url = page.url();
    const main = thread(page);
    const download = main.getByRole("button", { name: "Download original" });
    await expect(download).toBeVisible({ timeout: 20_000 });
    await download.click();
    await expect(main.getByRole("alert")).toHaveText("Couldn’t download the original. Messages flagged as spam can’t be downloaded.");
    await stillTheApp(page, url, popups);
  });

  test("downloads once the link arrives, however long that takes, without a new tab", async ({ page }) => {
    // Safari blocks a new tab opened after an await; a download in the same tab isn't blocked.
    let release!: () => void;
    const held = new Promise<void>((resolve) => {
      release = resolve;
    });
    await page.route("**/api/mailboxes/*/conversations/*/messages/*/original", async (route) => {
      await held;
      await route.continue();
    });
    const popups: Page[] = [];
    page.on("popup", (p) => popups.push(p));
    await page.goto("/");
    await openConversation(page, subject);
    const url = page.url();
    const download = thread(page).getByRole("button", { name: "Download original" });
    await expect(download).toBeVisible({ timeout: 20_000 });
    const file = page.waitForEvent("download");
    await download.click();
    await expect(thread(page).getByRole("button", { name: "Opening" })).toBeVisible();
    // Well past the click's user activation (about five seconds in Chrome).
    await page.waitForTimeout(5_500);
    release();
    const got = await file;
    expect(got.suggestedFilename()).toBe("message.eml");
    expect(await got.failure()).toBeNull();
    await stillTheApp(page, url, popups);
  });
});
