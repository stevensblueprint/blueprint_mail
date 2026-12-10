import type { Locator, Page } from "@playwright/test";
import { callApi, expect, tag, test } from "./support";

/**
 * Discarding or closing a draft never saves the booking link ticked in its link chip, and on a phone
 * the suggestion strip never lands on the chip being filled in.
 * The downloads (same tab, no new one) are pinned in 10-long.spec.ts.
 */

async function openNew(page: Page) {
  await page.getByRole("button", { name: "New email", exact: true }).first().click();
  const compose = page.getByRole("region", { name: "New email" }).or(page.getByRole("dialog", { name: "New email" }));
  await expect(compose).toBeVisible();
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

async function savedBookingLink(): Promise<string | undefined> {
  return (await callApi<{ profile: { bookingLink?: string } }>("alice", "GET", "/me")).body.profile.bookingLink;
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

/** New email with a link chip, a usable link typed in it and "Save as my booking link" ticked. */
async function ticked(page: Page) {
  const name = `Booking ${tag()}`;
  await template(name, "<p>Pick a time that suits you: [link]</p>");
  const profileWrites: string[] = [];
  page.on("request", (r) => {
    if (r.method() === "PUT" && new URL(r.url()).pathname.endsWith("/me/profile")) profileWrites.push(r.url());
  });
  await page.goto("/");
  const compose = await openNew(page);
  await insert(page, compose, name);
  const link = compose.getByRole("combobox", { name: "Fill in: link" });
  await link.click();
  await link.fill("https://cal.example.org/alice-discard");
  await page.getByRole("checkbox", { name: "Save as my booking link" }).check();
  await expect(link).toBeFocused();
  return { compose, link, profileWrites };
}

test.describe("a ticked “Save as my booking link”", () => {
  test.beforeEach(async () => {
    // No booking link saved, so a typed link offers to save it.
    expect((await callApi("alice", "PUT", "/me/profile", { bookingLink: null })).status).toBe(200);
  });

  for (const [device, width, height] of [
    ["desktop", 1440, 900],
    ["phone", 390, 844],
  ] as const)
    for (const control of ["Discard draft", "Close and keep draft"]) {
      test(`isn’t saved when “${control}” is what moves focus out of the chip (${device})`, async ({ page }) => {
        // On a phone the sheet stays in the page while it slides down, so this runs with motion on.
        await page.setViewportSize({ width, height });
        const { compose, profileWrites } = await ticked(page);
        await compose.getByRole("button", { name: control }).click();
        await expect(compose).toBeHidden();
        // Nothing to wait for if it works: give a stray save time to land, then look.
        await page.waitForTimeout(600);
        expect(profileWrites).toEqual([]);
        expect(await savedBookingLink()).toBeUndefined();
      });
    }

  test("is still saved when the member leaves the chip for the message text", async ({ page }) => {
    const { compose } = await ticked(page);
    await compose.getByRole("textbox", { name: "Message" }).click();
    await expect(compose.getByRole("textbox", { name: "Message" })).toContainText("https://cal.example.org/alice-discard");
    await expect.poll(savedBookingLink).toBe("https://cal.example.org/alice-discard");
    await compose.getByRole("button", { name: "Discard draft" }).click();
    expect((await callApi("alice", "PUT", "/me/profile", { bookingLink: null })).status).toBe(200);
  });
});

test("on a phone, the suggestion strip above the keyboard leaves the chip near the end of a short draft in view", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  const name = `Phone strip ${tag()}`;
  await template(name, "<p>Hi [their name],</p><p>Thanks for reaching out. We’d love to meet with [organization] next week.</p>");
  await page.goto("/");
  const compose = await openNew(page);
  // A recipient and a subject push the text down, and the recipient's organization becomes a
  // suggestion, so the strip is taller: the chip ends up where the strip lands.
  const to = compose.getByLabel("To", { exact: true });
  await to.fill("priya@harbor-food-bank.example.org");
  await to.press("Enter");
  await compose.getByPlaceholder("Subject").fill("Meeting next week");
  await insert(page, compose, name);
  await expect(compose.getByRole("combobox", { name: "Fill in: their name" })).toBeFocused();
  await page.keyboard.press("Tab");
  const chip = compose.getByRole("combobox", { name: "Fill in: organization" });
  await expect(chip).toBeFocused();

  await keyboard(page, 310);
  const strip = page.locator('.fi-pop[data-layout="strip"]');
  await expect(strip).toBeVisible();
  await expect(strip.getByRole("option", { name: "Harbor Food Bank" })).toBeVisible();
  const geometry = () =>
    page.evaluate(() => {
      const c = document.querySelector(".fi-input:focus")!.getBoundingClientRect();
      const s = document.querySelector('.fi-pop[data-layout="strip"]')!.getBoundingClientRect();
      const text = document.querySelector(".cmp-dialog .cmp-body")!.getBoundingClientRect();
      const keyboardTop = window.visualViewport!.offsetTop + window.visualViewport!.height;
      return {
        stripOnKeyboard: Math.abs(s.bottom - keyboardTop) < 1,
        chipAboveStrip: c.bottom <= s.top,
        chipInText: c.top >= text.top,
      };
    });
  await expect.poll(geometry).toEqual({ stripOnKeyboard: true, chipAboveStrip: true, chipInText: true });
  await expect(chip).toBeFocused();
  await page.screenshot({ path: test.info().outputPath("phone-chip-above-strip.png") });

  // The keyboard closes: the room kept for the strip goes with it.
  await keyboard(page, 0);
  await expect(page.locator('.fi-pop[data-layout="dock"]')).toBeVisible();
  await expect(chip).toBeFocused();
  expect(await page.locator(".cmp-dialog .cmp-body").evaluate((el) => (el as HTMLElement).style.paddingBottom)).toBe("");
  await compose.getByRole("button", { name: "Discard draft" }).click();
});
