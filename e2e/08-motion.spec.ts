import type { Page } from "@playwright/test";
import { expect, inbound, openConversation, tag, test, thread } from "./support";

/**
 * Motion is feedback, never a gate: these check what each animation leaves behind, that the reply
 * box keeps its shape while its text scrolls, and that reduced motion turns it all off.
 */

/** Records every `.list-ghost` (a leaving row's copy) added to the page, and whether it was hidden. */
async function watchGhosts(page: Page) {
  await page.evaluate(() => {
    const seen: { hidden: boolean; inert: boolean }[] = [];
    (window as unknown as { bpGhosts: typeof seen }).bpGhosts = seen;
    new MutationObserver((list) => {
      for (const m of list)
        for (const n of m.addedNodes)
          if (n instanceof HTMLElement && n.classList.contains("list-ghost"))
            seen.push({ hidden: n.getAttribute("aria-hidden") === "true", inert: n.inert });
    }).observe(document.body, { childList: true, subtree: true });
  });
  return () => page.evaluate(() => (window as unknown as { bpGhosts: { hidden: boolean; inert: boolean }[] }).bpGhosts);
}

/** Two of this test's conversations in Needs response, found by their tag; opens the first. */
async function resolveFirstOfTwo(page: Page) {
  const t = tag();
  await inbound({ from: "Avery Example <avery@example.org>", subject: `Booth layout ${t} one`, text: "Which table is ours?" });
  await inbound({ from: "Blake Example <blake@example.org>", subject: `Booth layout ${t} two`, text: "Is power available?" });
  await page.goto(`/?view=needs_response&q=${t}`);
  const list = page.getByRole("region", { name: "All mailboxes" });
  await expect(list.getByRole("button", { name: /Booth layout/ })).toHaveCount(2);
  await openConversation(page, `Booth layout ${t} two`);
  const ghosts = await watchGhosts(page);
  await thread(page).getByRole("button", { name: /^Status: Needs response/ }).click();
  await page.getByRole("menuitem", { name: "Resolved" }).click();
  await expect(list.getByRole("button", { name: /Booth layout/ })).toHaveCount(1);
  return { list, ghosts };
}

test("a resolved conversation fades out of the list while the rows below close the gap, then nothing is left behind", async ({ page }) => {
  const { list, ghosts } = await resolveFirstOfTwo(page);
  // The copy that fades is out of the accessibility tree and gone once it has faded.
  await expect.poll(ghosts).toEqual([{ hidden: true, inert: true }]);
  await expect(page.locator(".list-ghost")).toHaveCount(0);
  await expect(list.getByRole("button", { name: /Booth layout/ })).toHaveCount(1);
  // The row that slid up ends where it belongs, with no transform left on it.
  await expect.poll(() => page.evaluate(() => [...document.querySelectorAll("li[data-key]")].every((li) => li.getAnimations().length === 0))).toBe(true);
});

test("the reply box keeps its top edge, To and From in view and Send in place while a long reply scrolls", async ({ page }) => {
  const t = tag();
  const subject = `Pantry volunteers ${t}`;
  await inbound({ from: "Priya Raman <priya@harbor-food-bank.example.org>", subject, text: "We heard Blueprint builds tools for nonprofits." });
  await page.goto("/");
  await openConversation(page, subject);
  const reply = thread(page).getByRole("region", { name: "Reply" });
  await reply.getByRole("textbox", { name: "Reply" }).click();
  await reply.getByRole("button", { name: "Insert template" }).click();
  await page.keyboard.type("NPO cold introduction");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "Fill in: organization" })).toBeFocused();

  const measure = () =>
    page.evaluate(() => {
      const [main, card, lines, dock, send] = [".thread-main", ".cmp-reply > .cmp", ".cmp-reply .cmp-lines", ".cmp-reply .cmp-dock", ".cmp-reply .cmp-send .bp-btn"].map(
        (s) => document.querySelector(s)!.getBoundingClientRect(),
      );
      const body = document.querySelector<HTMLElement>(".cmp-reply .cmp-body")!;
      return { main: main!, card: card!, lines: lines!, dock: dock!, send: send!, scrolls: body.scrollHeight > body.clientHeight };
    });
  const a = await measure();
  // The text is taller than the box: only the text scrolls.
  expect(a.scrolls).toBe(true);
  expect(a.card.top).toBeGreaterThanOrEqual(a.main.top);
  expect(a.lines.top).toBeGreaterThanOrEqual(a.card.top);
  // The toolbar is the bottom of the card: no strip of empty card under it.
  expect(Math.abs(a.card.bottom - a.dock.bottom)).toBeLessThanOrEqual(1);

  // Send stops at the chips left; the box, its header and Send don't move.
  await reply.getByRole("button", { name: "Send and resolve" }).click();
  await expect(reply.getByRole("status").filter({ hasText: "fill-ins left" })).toHaveText("5 fill-ins left");
  await page.locator(".cmp-reply .cmp-body").evaluate((el) => el.scrollTo(0, el.scrollHeight));
  const b = await measure();
  expect(b.lines.top).toBeCloseTo(a.lines.top, 0);
  expect(b.send.top).toBeCloseTo(a.send.top, 0);
  expect(b.card.top).toBeCloseTo(a.card.top, 0);
});

test("moving between fill-ins swaps their suggestions in place, without an entrance", async ({ page }) => {
  const t = tag();
  const subject = `Pantry scheduling ${t}`;
  await inbound({ from: "Priya Raman <priya@harbor-food-bank.example.org>", subject, text: "Could you help with scheduling?" });
  await page.goto("/");
  await openConversation(page, subject);
  const reply = thread(page).getByRole("region", { name: "Reply" });
  await reply.getByRole("textbox", { name: "Reply" }).click();
  await reply.getByRole("button", { name: "Insert template" }).click();
  await page.keyboard.type("NPO cold introduction");
  await page.keyboard.press("Enter");
  // Opened from the editor: it grows out of the chip, briefly.
  const first = page.getByRole("group", { name: "Which organization?" });
  await expect(first).toBeVisible();
  await expect(first).not.toHaveAttribute("data-instant");
  expect(await first.evaluate((el) => getComputedStyle(el).animationName)).toBe("fi-pop-in");
  // Tab to the next chip: the suggestions move to it at once, with no entrance.
  await page.keyboard.press("Tab");
  const next = page.locator(".fi-pop");
  await expect(next).toHaveCount(1);
  await expect(next).toHaveAttribute("data-instant", "");
  await expect.poll(() => next.evaluate((el) => el.getAnimations().length)).toBe(0);
  // A click on another chip opens it with the entrance again, from that chip.
  await page.keyboard.press("Escape");
  await expect(next).toHaveCount(0);
  await reply.getByRole("textbox", { name: "Reply" }).click({ position: { x: 4, y: 4 } });
  await page.waitForTimeout(300);
  const org = page.getByRole("combobox", { name: "Fill in: organization" });
  await org.click();
  const reopened = page.getByRole("group", { name: "Which organization?" });
  await expect(reopened).toBeVisible();
  await expect(reopened).not.toHaveAttribute("data-instant");
  expect(await reopened.evaluate((el) => getComputedStyle(el).animationName)).toBe("fi-pop-in");
});

test.describe("phone New email sheet", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test("is shorter than the screen, over a blurred app, and slides down when closed", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "New email" }).first().click();
    const sheet = page.getByRole("dialog", { name: "New email" });
    await expect(sheet).toBeVisible();
    // Risen into place.
    await expect.poll(() => sheet.evaluate((el) => el.getAnimations().length)).toBe(0);
    const box = (await sheet.boundingBox())!;
    expect(box.y).toBeGreaterThanOrEqual(100);
    expect(box.y + box.height).toBeCloseTo(844, 0);
    expect(await page.locator(".cmp-scrim").evaluate((el) => getComputedStyle(el).backdropFilter)).toContain("blur");

    await sheet.getByRole("button", { name: "Close and keep draft" }).click();
    // On its way down it takes no taps, then it's gone.
    await expect(sheet).toHaveAttribute("data-closing", "");
    await expect(sheet).toBeHidden();
    await expect(page.locator(".cmp-scrim")).toHaveCount(0);
  });

  test("follows a drag on its header and closes past a third of the way", async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: "New email" }).first().click();
    const sheet = page.getByRole("dialog", { name: "New email" });
    await expect(sheet).toBeVisible();
    await expect.poll(() => sheet.evaluate((el) => el.getAnimations().length)).toBe(0);
    const head = (await sheet.locator(".cmp-dialog-head").boundingBox())!;
    const top = (await sheet.boundingBox())!.y;
    await page.mouse.move(head.x + 150, head.y + 10);
    await page.mouse.down();
    // A short drag follows the finger; held, then let go, it settles back.
    await page.mouse.move(head.x + 150, head.y + 70, { steps: 4 });
    expect(Math.abs((await sheet.boundingBox())!.y - (top + 60))).toBeLessThanOrEqual(2);
    await page.waitForTimeout(150);
    await page.mouse.up();
    await expect.poll(async () => Math.round((await sheet.boundingBox())!.y)).toBe(Math.round(top));
    // A long one closes it.
    await page.mouse.move(head.x + 150, head.y + 10);
    await page.mouse.down();
    await page.mouse.move(head.x + 150, head.y + 400, { steps: 10 });
    await page.mouse.up();
    await expect(sheet).toBeHidden();
  });
});

test.describe("reduced motion", () => {
  test.use({ reducedMotion: "reduce" });

  test("turns off the app's motion: tokens are 0ms and nothing animates on resolve", async ({ page }) => {
    const { ghosts } = await resolveFirstOfTwo(page);
    expect(await page.evaluate(() => ["fast", "base", "slow"].map((k) => getComputedStyle(document.documentElement).getPropertyValue(`--bp-${k}`).trim()))).toEqual([
      "0ms",
      "0ms",
      "0ms",
    ]);
    // No fading copy, and no row slides.
    expect(await ghosts()).toEqual([]);
    expect(await page.evaluate(() => document.getAnimations().filter((a) => a.playState === "running" && !(a instanceof CSSAnimation)).length)).toBe(0);
  });

  test.describe("on a phone", () => {
    test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

    test("the sheet opens and closes at once", async ({ page }) => {
      await page.goto("/");
      await page.getByRole("button", { name: "New email" }).first().click();
      const sheet = page.getByRole("dialog", { name: "New email" });
      await expect(sheet).toBeVisible();
      expect(await sheet.evaluate((el) => getComputedStyle(el).animationDuration)).toBe("0s");
      expect((await sheet.boundingBox())!.y).toBeGreaterThanOrEqual(100);
      await sheet.getByRole("button", { name: "Close and keep draft" }).click();
      // Closed in the same task: no slide to wait through.
      await expect(sheet).toHaveCount(0, { timeout: 500 });
    });
  });
});
