import path from "node:path";
import type { Page } from "@playwright/test";
import { devices } from "@playwright/test";
import { shape } from "./seeds";
import { expect, openConversation, tag, test, thread as conversationPane } from "./support";

/*
 * Layout under worst-case data, through the dev-only ?stress= scenarios (src/dev/stress.ts). Each
 * check pins a layout that once broke. STRESS_SHOTS=<dir> saves screenshots for a visual pass.
 */
const SHOTS = process.env.STRESS_SHOTS;
async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: path.join(SHOTS, `${name}.png`), fullPage: false });
}

/** No sideways scrolling of the page itself. */
async function expectNoPageOverflow(page: Page) {
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
  expect(overflow, "page scrolls sideways").toBeLessThanOrEqual(0);
}

/** Every element inside `selector` stays within its right edge (nothing pushed out of the row). */
async function expectContained(page: Page, selector: string) {
  const escaped = await page.evaluate((sel) => {
    const out: string[] = [];
    for (const box of document.querySelectorAll<HTMLElement>(sel)) {
      const r = box.getBoundingClientRect();
      if (r.width === 0) continue;
      if (r.right > window.innerWidth + 1) out.push(`${sel}: ${Math.round(r.right - window.innerWidth)}px past the window`);
      for (const el of box.querySelectorAll<HTMLElement>("*")) {
        // Text inside an ellipsis box overflows that box by design; the box itself must fit.
        let clipped = false;
        for (let a = el.parentElement; a && a !== box; a = a.parentElement) {
          if (getComputedStyle(a).overflowX !== "visible") clipped = true;
        }
        if (clipped) continue;
        const e = el.getBoundingClientRect();
        if (e.width && e.right > r.right + 1) out.push(`${el.className || el.tagName}: ${Math.round(e.right - r.right)}px past ${sel}`);
      }
    }
    return [...new Set(out)].slice(0, 10);
  }, selector);
  expect(escaped).toEqual([]);
}

for (const [label, viewport] of [
  ["desktop", { width: 1440, height: 900 }],
  ["phone", { width: 390, height: 844 }],
] as const) {
  test.describe(`stress (${label})`, () => {
    test.use({ viewport });

    test("worst-case names, subjects and mailboxes", async ({ page }) => {
      await page.goto("/?stress=worst");
      await expect(page.getByRole("button", { name: /Wolfeschlegel/ }).first()).toBeVisible();
      await shot(page, `${label}-worst-list`);
      await expectNoPageOverflow(page);
      await expectContained(page, ".bp-row");
      if (label === "desktop") await expectContained(page, 'nav[aria-label="Mailboxes"]');
    });

    test("worst-case signature, template and new email", async ({ page }) => {
      await page.goto("/settings/signatures?stress=worst");
      await expect(page.getByRole("list", { name: "Your signatures" })).toBeVisible();
      await shot(page, `${label}-worst-settings`);
      await expectNoPageOverflow(page);
      await expectContained(page, ".set-section-body");
      await expectContained(page, ".bp-card-row > div");
      await page.goto("/?stress=worst");
      await page.getByRole("button", { name: "New email" }).first().click();
      // A sheet on a phone; on a desktop, the reading pane.
      const box = page.getByRole(label === "phone" ? "dialog" : "region", { name: "New email" });
      await box.getByRole("button", { name: "Insert template" }).click();
      await page.getByRole("option").first().click();
      await shot(page, `${label}-worst-new-email`);
      await expectNoPageOverflow(page);
      await expectContained(page, label === "phone" ? ".cmp-dialog" : ".cmp-pane");
    });

    test("300-message thread with a huge HTML email", async ({ page }) => {
      await page.goto("/?stress=worst");
      await page.getByRole("button", { name: /Re: Fwd: Re: \[External\]/ }).first().click();
      const thread = page.getByRole("main", { name: "Conversation" });
      // The newest three are open; the 297 before them are one line each.
      await expect(thread.locator("article[data-message-id]")).toHaveCount(3);
      await expect(thread.locator(".message-collapsed")).toHaveCount(297);
      await shot(page, `${label}-worst-thread-top`);
      await thread.locator("iframe.mail-frame").last().scrollIntoViewIfNeeded();
      await shot(page, `${label}-worst-thread-html`);
      // The 1,400 px newsletter reflows to the column: the frame fits its card, the card fits the pane.
      const frame = await thread
        .locator("iframe.mail-frame")
        .last()
        .evaluate((f: HTMLIFrameElement) => {
          const d = f.contentDocument!.documentElement;
          const pane = f.closest(".thread-scroll")!.getBoundingClientRect();
          const r = f.getBoundingClientRect();
          return { contentFits: d.scrollWidth <= d.clientWidth, frameInPane: r.left >= pane.left && r.right <= pane.right };
        });
      expect(frame).toEqual({ contentFits: true, frameInPane: true });
      await expectNoPageOverflow(page);
      await expectContained(page, ".thread-scroll");
    });

    test("counts from a partial tally read as at least N", async ({ page }) => {
      // 1,000 conversations: the counts come from the newest 100 (COUNTS_LIMIT), 50 unread and 34 to answer.
      await page.goto("/?stress=rows1000");
      const tabs = page.getByRole("tablist", { name: "Views" });
      const unread = tabs.getByRole("tab", { name: "Unread, at least 50" });
      await expect(unread).toHaveText(/50\+$/);
      await expect(tabs.getByRole("tab", { name: "Needs response, at least 34" })).toHaveText(/34\+$/);
      if (label === "desktop") {
        await expect(page.getByRole("button", { name: /^All mailboxes\s*, at least 34 need a response$/ })).toContainText("34+");
      }
      const tabHeight = await unread.evaluate((el) => el.getBoundingClientRect().height);
      await shot(page, `${label}-partial-counts`);
      await expectNoPageOverflow(page);

      // The widest a partial count can be is "100+" (every one of the 100 counted). It keeps the tab one line high.
      await page.locator(".bp-tabs .bp-badge").evaluateAll((badges) => badges.forEach((b) => (b.textContent = "100+")));
      expect(await unread.evaluate((el) => el.getBoundingClientRect().height)).toBe(tabHeight);
      const badge = await page
        .locator(".bp-tabs .bp-badge")
        .first()
        .evaluate((b) => ({ height: b.getBoundingClientRect().height, lines: b.getClientRects().length }));
      expect(badge).toEqual({ height: 20, lines: 1 });
      await expectNoPageOverflow(page);
      // Past 100 conversations "100+" is the usual state, so on a desktop all five tabs fit the pane
      // with no scroll and no fade. A phone keeps the sideways scroller.
      if (label === "desktop") expect(await tabsFit(page)).toEqual({ scrolls: false, faded: false, outside: [] });
      // On a phone the wider counts push the row past the edge, and the edge fades to say so.
      else await expect.poll(() => tabsFit(page).then((f) => f.scrolls && f.faded)).toBe(true);
      await shot(page, `${label}-partial-counts-100`);
    });

    test("a warning badge sits on the subject's line", async ({ page }) => {
      await page.goto("/?stress=worst");
      const flagged = page.locator(".bp-row", { has: page.locator(".bp-flag") }).first();
      await expect(flagged).toBeVisible();
      const plain = page.locator(".bp-row:not(:has(.bp-flag))").first();
      const [a, b] = await Promise.all([flagged, plain].map((row) => row.evaluate((el) => el.getBoundingClientRect().height)));
      expect(a, "a flagged row is as tall as a normal one").toBe(b);
      const geometry = await flagged.evaluate((row) => {
        const flag = row.querySelector(".bp-flag")!.getBoundingClientRect();
        const subject = row.querySelector(".bp-row-subject")!.getBoundingClientRect();
        const text = row.querySelector(".bp-row-text")!.getBoundingClientRect();
        return {
          offset: Math.abs(flag.top + flag.height / 2 - (subject.top + subject.height / 2)),
          // The ellipsis box clips: the badge and subject stay inside it.
          inside: flag.top >= text.top - 0.5 && flag.bottom <= text.bottom + 0.5 && subject.bottom <= text.bottom + 0.5,
        };
      });
      expect(geometry.offset, "badge and subject centres").toBeLessThanOrEqual(2);
      expect(geometry.inside, "badge and subject inside the row's text box").toBe(true);
    });
  });
}

/** Whether the view tabs scroll or fade, and which tabs end outside the list pane. */
function tabsFit(page: Page) {
  return page.locator(".list-tabs .bp-tabs").evaluate((bar) => {
    const pane = bar.closest(".list-pane")!.getBoundingClientRect();
    const box = bar.getBoundingClientRect();
    const outside = [...bar.querySelectorAll<HTMLElement>('[role="tab"]')]
      .filter((t) => {
        const r = t.getBoundingClientRect();
        return r.left < Math.max(pane.left, box.left) - 0.5 || r.right > Math.min(pane.right, box.right) + 0.5;
      })
      .map((t) => t.textContent);
    return {
      scrolls: bar.scrollWidth > bar.clientWidth,
      faded: bar.hasAttribute("data-more-end") || bar.hasAttribute("data-more-start"),
      outside,
    };
  });
}

test.describe("stress: view tabs at a tablet width", () => {
  test.use({ viewport: { width: 820, height: 1180 } });

  test("with 100+ badges the tabs scroll sideways and fade the edge", async ({ page }) => {
    await page.goto("/?stress=rows1000");
    await expect(page.getByRole("tab", { name: "Unread, at least 50" })).toBeVisible();
    await page.locator(".bp-tabs .bp-badge").evaluateAll((badges) => badges.forEach((b) => (b.textContent = "100+")));
    await expect.poll(() => tabsFit(page).then((f) => f.scrolls && f.faded)).toBe(true);
    await shot(page, "tablet-partial-counts-100");
    await expectNoPageOverflow(page);
  });
});

test.describe("stress: list size and counts", () => {
  test("1,000 conversations load page by page and stay responsive", async ({ page }) => {
    test.setTimeout(120_000);
    await page.goto("/?stress=rows1000");
    const rows = page.locator(".bp-row");
    await expect(rows).toHaveCount(30);
    const more = page.getByRole("button", { name: "Load more" });
    while (await more.isVisible()) {
      const n = await rows.count();
      await more.click();
      await expect.poll(() => rows.count()).toBeGreaterThan(n);
    }
    await expect(rows).toHaveCount(1000);
    // A poll that changes one conversation re-renders one row: time a keyboard move through the list.
    const ms = await page.evaluate(async () => {
      const t = performance.now();
      document.querySelector<HTMLElement>(".bp-row")?.focus();
      for (let i = 0; i < 20; i++) document.dispatchEvent(new KeyboardEvent("keydown", { key: "j", bubbles: true }));
      await new Promise((r) => requestAnimationFrame(() => r(null)));
      return performance.now() - t;
    });
    expect(ms, "20 j presses over 1,000 rows").toBeLessThan(500);
    await shot(page, "rows1000");
    await expectNoPageOverflow(page);
  });

  test("one of everything: singular counts", async ({ page }) => {
    await page.goto("/?stress=one");
    await expect(page.getByRole("button", { name: /^All mailboxes\s*, 1 needs a response$/ })).toBeVisible();
    await shot(page, "one");
  });

  test("zero mailboxes: says so instead of an empty inbox", async ({ page }) => {
    await page.goto("/?stress=empty");
    await expect(page.getByText("No mailboxes yet")).toBeVisible();
    await shot(page, "empty");
  });
});

test.describe("stress: failing API", () => {
  test("API unreachable: an honest error page with Try again", async ({ page }) => {
    await page.goto("/?stress=offline");
    await expect(page.getByRole("heading", { name: "Couldn’t reach the mail service" })).toBeVisible({ timeout: 15_000 });
    await expect(page.getByRole("button", { name: "Try again" })).toBeVisible();
    await shot(page, "offline");
  });

  test("500: says the service had a problem, not that it was unreachable", async ({ page }) => {
    await page.goto("/?stress=500");
    await expect(page.getByRole("heading", { name: "The mail service had a problem" })).toBeVisible({ timeout: 15_000 });
    await shot(page, "500");
  });

  test("403: the no-access page", async ({ page }) => {
    await page.goto("/?stress=403");
    await expect(page.getByRole("heading", { name: "You don’t have access yet" })).toBeVisible();
    await expect(page.getByText(/Ask an E-Board admin to add you to the eboard-mail group\. Then sign out and sign in again\./)).toBeVisible();
    await shot(page, "403");
  });

  test("401 mid-session: back to sign in, not a broken inbox", async ({ page }) => {
    await page.goto("/?stress=401mid");
    await page.locator(".bp-row").first().click();
    // Local development has no managed login, so it says the local session was refused.
    await expect(page.getByRole("heading", { name: "Local sign-in didn’t work" })).toBeVisible();
    await expect(page).toHaveTitle("Sign in · Blueprint Mail");
    await shot(page, "401mid");
  });

  test("slow API (3 s): loading states, then the inbox", async ({ page }) => {
    test.setTimeout(60_000);
    await page.goto("/?stress=slow");
    await expect(page.getByText("Loading Blueprint Mail")).toBeVisible();
    await expect(page.locator(".bp-row").first()).toBeVisible({ timeout: 15_000 });
    await page.locator(".bp-row").first().click();
    await expect(page.getByRole("status", { name: "Loading conversation" })).toBeVisible();
    await shot(page, "slow-thread-loading");
    await expect(page.getByRole("main", { name: "Conversation" })).toBeVisible({ timeout: 15_000 });
  });

  test("connection lost mid-session: rows and thread stay, marked as not current", async ({ page, context, allowConsole }) => {
    allowConsole(/net::ERR_INTERNET_DISCONNECTED/);
    await page.goto("/");
    await page.locator(".bp-row").first().click();
    await expect(page.getByRole("main", { name: "Conversation" })).toBeVisible();
    await expect(page.getByRole("textbox", { name: "Reply" })).toBeVisible();
    await context.setOffline(true);
    await expect(page.getByText(/Offline, mail as of/)).toBeVisible();
    await expect(page.getByText(/You’re offline\. Showing this conversation as of/)).toBeVisible();
    await expect(page.locator(".bp-row").first()).toBeVisible();
    await shot(page, "offline-mid-session");
    await context.setOffline(false);
    await expect(page.getByText(/You’re offline|Offline, mail as of/)).toHaveCount(0);
  });

  test("sending while offline: fails at once, keeps the draft, sends nothing later", async ({ page, context, allowConsole }) => {
    allowConsole(/net::ERR_INTERNET_DISCONNECTED/);
    const sends: string[] = [];
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/reply")) sends.push(r.url());
    });
    await page.goto("/");
    await page.locator(".bp-row").first().click();
    const reply = page.getByRole("region", { name: "Reply" });
    const editor = reply.getByRole("textbox", { name: "Reply" });
    await editor.click();
    await editor.pressSequentially("Offline draft text.");
    await context.setOffline(true);
    await reply.getByRole("button", { name: "Send and resolve" }).click();
    await expect(reply.getByRole("alert")).toHaveText("You’re offline, so nothing was sent. Your draft is still here. Send it once you’re back online.");
    await expect(reply.getByText("Not sent")).toBeVisible();
    await expect(editor).toContainText("Offline draft text.");
    await shot(page, "offline-send");
    await context.setOffline(false);
    await page.waitForTimeout(500);
    expect(sends).toEqual([]);
  });

  test("connection lost before the reply box loaded: says to reload once online", async ({ page, context, allowConsole }) => {
    allowConsole(/net::ERR_INTERNET_DISCONNECTED/);
    // React reports the error the boundary caught; the boundary shows the notice below.
    allowConsole(/Failed to fetch dynamically imported module[\s\S]*LoadBoundary/);
    // The composer's code is held back until the connection drops, then fails like a lost request.
    let drop!: () => void;
    const dropped = new Promise<void>((r) => (drop = r));
    await page.route(/\/src\/features\/compose\//, async (r) => {
      await dropped;
      await r.abort("internetdisconnected");
    });
    await page.goto("/");
    await page.locator(".bp-row").first().click();
    await expect(page.getByRole("main", { name: "Conversation" })).toBeVisible();
    await context.setOffline(true);
    drop();
    await expect(page.getByRole("alert").filter({ hasText: "You’re offline, so the reply box couldn’t load." })).toBeVisible();
    await shot(page, "offline-reply-chunk");
  });
});

test.describe("touch: 44 px hit areas at 390 x 844 with a coarse pointer", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true, deviceScaleFactor: 3, userAgent: devices["iPhone 13"].userAgent });

  test("every button answers taps in at least 44 x 44 px", async ({ page }) => {
    expect(await page.evaluate(() => matchMedia("(pointer: coarse)").matches)).toBe(true);
    const small = async () =>
      page.evaluate(() => {
        const out: string[] = [];
        for (const el of document.querySelectorAll<HTMLElement>("button, a[href], [role=tab]")) {
          const b = el.getBoundingClientRect();
          if (!b.width || !b.height || el.closest('nav[aria-label="Stress data (dev only)"]')) continue;
          const after = getComputedStyle(el, "::after");
          const hit = after.position === "absolute" && after.content !== "none";
          const w = Math.max(b.width, hit ? parseFloat(after.width) : 0);
          const h = Math.max(b.height, hit ? parseFloat(after.height) : 0);
          // Tabs keep their 40 px height (their row scrolls sideways); everything else gets 44.
          if (w < 44 || h < (el.getAttribute("role") === "tab" ? 40 : 44)) out.push(`${el.getAttribute("aria-label") || el.textContent?.trim().slice(0, 30)} ${Math.round(w)}x${Math.round(h)}`);
        }
        return out;
      });
    await page.goto("/");
    await page.locator(".bp-row").first().waitFor();
    expect(await small()).toEqual([]);
    await page.locator(".bp-row").first().click();
    await page.getByRole("region", { name: "Reply" }).waitFor();
    expect(await small()).toEqual([]);
    await page.goto("/settings/signatures");
    await page.getByRole("button", { name: "New signature" }).waitFor();
    expect(await small()).toEqual([]);

    // Attachment downloads wrap onto several rows at this width; their touch areas must not overlap.
    const [subject] = await shape("withAttachments", { tag: tag() });
    await page.goto("/");
    await openConversation(page, subject!);
    await expect(conversationPane(page).getByRole("button", { name: /^Download / })).toHaveCount(4);
    expect(await small()).toEqual([]);
    const overlaps = await page.evaluate(() => {
      const areas = [...document.querySelectorAll<HTMLElement>(".message-files button")].map((el) => {
        const b = el.getBoundingClientRect();
        const w = Math.max(b.width, 44);
        const h = Math.max(b.height, 44);
        const x = b.left + b.width / 2 - w / 2;
        const y = b.top + b.height / 2 - h / 2;
        return { name: el.getAttribute("aria-label") ?? "", x, y, r: x + w, b: y + h, top: b.top };
      });
      const out: string[] = [];
      for (const [i, a] of areas.entries())
        for (const c of areas.slice(i + 1)) if (a.x < c.r - 0.5 && c.x < a.r - 0.5 && a.y < c.b - 0.5 && c.y < a.b - 0.5) out.push(`${a.name} / ${c.name}`);
      return { out, rows: new Set(areas.map((a) => Math.round(a.top))).size };
    });
    expect(overlaps.rows, "the files wrap at 390").toBeGreaterThan(1);
    expect(overlaps.out).toEqual([]);
  });
});
