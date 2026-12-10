import { randomUUID } from "node:crypto";
import { readFileSync } from "node:fs";
import path from "node:path";
import type { Locator, Page } from "@playwright/test";
import { callApi, escape, expect, openConversation, outbox, tag, test, thread } from "./support";
import { shape } from "./seeds";

/**
 * The shapes of mail the club's inbox receives (the mail service's src/local/shapes.ts), as a
 * member sees them: list rows, quoted history folded in the reading pane, forwards, invitations,
 * a newsletter, attachments, awkward subjects, non-English mail and automatic mail.
 * Set E2E_SHOTS_DIR to keep screenshots of each shape.
 */

const SHOTS = process.env.E2E_SHOTS_DIR;
async function shot(page: Page, name: string, target?: Locator): Promise<void> {
  if (!SHOTS) return;
  const file = path.join(SHOTS, `${name}.png`);
  await (target ? target.screenshot({ path: file }) : page.screenshot({ path: file }));
}

const DESKTOP = { width: 1440, height: 900 };
const PHONE = { width: 390, height: 844 };

function row(page: Page, text: string): Locator {
  return page.getByRole("button", { name: new RegExp(escape(text)) }).first();
}

/** The body frame of the open message from `sender`. */
function body(page: Page, sender: string) {
  return thread(page).frameLocator(`iframe[title="Message from ${sender}"]`).locator("body");
}

async function noPageOverflow(page: Page, label: string): Promise<void> {
  const { scroll, width } = await page.evaluate(() => ({ scroll: document.documentElement.scrollWidth, width: window.innerWidth }));
  expect(scroll, `${label}: no sideways page scroll`).toBeLessThanOrEqual(width);
}

test.describe("replies above long quoted history", () => {
  test("Gmail: the row shows the new text, and the pane folds every earlier message behind Show quoted text", async ({ page }) => {
    const t = tag();
    const [subject] = await shape("gmailReply", { tag: t });
    await page.goto("/");
    const snippet = row(page, subject!).locator(".bp-row-snippet");
    await expect(snippet).toHaveText("Thursday at 4 works for us. I’ll bring the volunteer roster so we can map shifts to the new tool. Tomás");

    await openConversation(page, subject!);
    const main = body(page, "Tomás Rivera");
    await expect(main).toContainText("Thursday at 4 works for us.");
    await expect(main).not.toContainText("wrote:");
    await expect(main).not.toContainText("Riverbend Tutoring Collective, a small after-school program");
    await shot(page, "gmail-reply-folded");
    await thread(page).getByRole("button", { name: "Show quoted text" }).click();
    const quoted = thread(page).frameLocator('iframe[title="Message from Tomás Rivera, quoted text"]').locator("body");
    await expect(quoted).toContainText("On Mon, Dec 7, 2026 at 3:12 PM Stevens Blueprint");
    await expect(quoted).toContainText("Riverbend Tutoring Collective, a small after-school program");
    await shot(page, "gmail-reply-unfolded");
  });

  test("Outlook: the row shows the new text, and the From/Sent block and the old message fold", async ({ page }) => {
    const t = tag();
    const [subject] = await shape("outlookReply", { tag: t });
    await page.goto("/");
    await expect(row(page, subject!).locator(".bp-row-snippet")).toHaveText(
      "Friday morning is better for our board. Could we move the call to 10:30? Nadia Okafor Operations, Maple Street Food Co-op",
    );
    await openConversation(page, subject!);
    const main = body(page, "Nadia Okafor");
    await expect(main).toContainText("Could we move the call to 10:30?");
    await expect(main).not.toContainText("Sent:");
    await expect(main).not.toContainText("Thanks for walking us through");
    await expect(main.locator("hr")).toHaveCount(0);
    await shot(page, "outlook-reply-folded");
    await thread(page).getByRole("button", { name: "Show quoted text" }).click();
    const quoted = thread(page).frameLocator('iframe[title="Message from Nadia Okafor, quoted text"]').locator("body");
    await expect(quoted).toContainText("Sent: Monday, December 7, 2026 3:12 PM");
    await expect(quoted).toContainText("Thanks for walking us through the co-op’s stock counts.");
  });

  test("plain text: the row and the pane show the new text, with the On … wrote: block folded", async ({ page }) => {
    const t = tag();
    const [subject] = await shape("plainReply", { tag: t });
    await page.goto("/");
    await expect(row(page, subject!).locator(".bp-row-snippet")).toHaveText("That makes sense, thank you. I’ll apply in the fall cycle and keep an eye on the club page. Sam");
    await openConversation(page, subject!);
    const text = thread(page).locator(".mail-text").first();
    await expect(text).toContainText("I’ll apply in the fall cycle");
    await expect(text).not.toContainText("wrote:");
    await thread(page).getByRole("button", { name: "Show quoted text" }).click();
    await expect(thread(page).locator(".mail-text-quoted")).toContainText("> Our project-team applications closed in September");
  });
});

test.describe("forwards", () => {
  test("a forward shows the forwarded message in place, with nothing to unfold", async ({ page }) => {
    const t = tag();
    const [subject] = await shape("forward", { tag: t });
    await page.goto("/");
    await expect(row(page, subject!).locator(".bp-row-snippet")).toHaveText("Sharing in case the nonprofit team wants to apply.");
    await openConversation(page, subject!);
    const main = body(page, "Leah Brandt");
    await expect(main).toContainText("---------- Forwarded message ---------");
    await expect(main).toContainText("The Civic Tech Fund is opening a round of microgrants");
    await expect(thread(page).getByRole("button", { name: "Show quoted text" })).toHaveCount(0);
    await shot(page, "forward");
  });

  test("a forward of a forward with no note shows both headers and the content", async ({ page }) => {
    const t = tag();
    const [subject] = await shape("nestedForward", { tag: t });
    await page.goto("/");
    await openConversation(page, subject!);
    const main = body(page, "Leah Brandt");
    await expect(main).toContainText("From: Outreach Team");
    await expect(main).toContainText("From: Program Office");
    await expect(main).toContainText("The Data for Good fellowship pairs graduate students");
    await expect(thread(page).getByRole("button", { name: "Show quoted text" })).toHaveCount(0);
    await shot(page, "forward-nested");
  });
});

test.describe("calendar invitations", () => {
  test("an invitation quoted under a note: the note shows, the invitation folds", async ({ page }) => {
    const t = tag();
    const [subject] = await shape("quotedInvite", { tag: t });
    await page.goto("/");
    await expect(row(page, subject!).locator(".bp-row-snippet")).toHaveText(/^Adding Priya from our nonprofit team/);
    await openConversation(page, subject!);
    await expect(body(page, "Ravi Menon")).toContainText("I can’t make the 14th");
    await expect(body(page, "Ravi Menon")).not.toContainText("Joining info");
    await thread(page).getByRole("button", { name: "Show quoted text" }).click();
    const quoted = thread(page).frameLocator('iframe[title="Message from Ravi Menon, quoted text"]').locator("body");
    await expect(quoted).toContainText("Semester planning with Lumen Robotics Club");
    await expect(quoted).toContainText("Joining info");
    await shot(page, "calendar-invite-quoted");
  });

  test("a platform invitation shows its details and lists its calendar files", async ({ page }) => {
    const t = tag();
    const [subject] = await shape("platformInvite", { tag: t });
    await page.goto("/");
    await openConversation(page, subject!);
    await expect(thread(page).frameLocator('iframe[title^="Message from Harper Quinn"]').locator("body")).toContainText("Organizer: Harper Quinn");
    // The text/calendar part and its identical invite.ics are one file.
    const files = thread(page).locator(".message-files li");
    await expect(files).toHaveCount(1);
    const [download] = await Promise.all([page.waitForEvent("download"), files.getByRole("button", { name: /^Download invite\.ics, / }).click()]);
    expect(download.suggestedFilename()).toBe("invite.ics");
    expect(readFileSync(await download.path(), "utf8")).toContain("UID:partner-checkin@calendar.example.com");
    await shot(page, "calendar-invite-platform");
  });
});

test("a link-heavy newsletter renders sanitized: every link kept with our rel, no scripts or remote images", async ({ page }) => {
  const t = tag();
  const [subject] = await shape("newsletter", { tag: t });
  await page.goto("/");
  await expect(row(page, subject!).locator(".bp-row-snippet")).toHaveText(/^Eight community tech stories, three new grants and a mentor drive\./);
  await openConversation(page, subject!);
  await expect(thread(page).getByText("Remote images are blocked so senders can’t tell when you open this email.")).toBeVisible();
  const main = body(page, "Community Tech Digest");
  await expect(main).toContainText("Story 8: a volunteer team ships a tool");
  // The document's <title> isn't part of the message: the visible text starts with the newsletter's own heading.
  expect((await main.innerText()).trim()).toMatch(/^Winter edition/);
  await expect(main.locator("a")).toHaveCount(15);
  await expect(main.locator('a:not([rel="noopener noreferrer nofollow"])')).toHaveCount(0);
  await expect(main.locator("script, img, style, title")).toHaveCount(0);
  await expect(main.getByRole("link", { name: "Unsubscribe" })).toBeVisible();
  for (const size of [DESKTOP, PHONE]) {
    await page.setViewportSize(size);
    await noPageOverflow(page, `newsletter at ${size.width}`);
  }
  await page.setViewportSize(DESKTOP);
  await shot(page, "newsletter");
});

test("four attachments are listed by name, apart from the links in the body", async ({ page }) => {
  const t = tag();
  const [subject] = await shape("withAttachments", { tag: t });
  await page.goto("/");
  await openConversation(page, subject!);
  const files = thread(page).locator(".message-files li");
  await expect(files).toHaveText([/Riverbend budget 2027\.pdf/, /tutor-roster\.csv/, /site-sketch\.png/, /requirements notes\.txt/]);
  await expect(body(page, "Tomás Rivera").locator("a")).toHaveCount(3);
  await shot(page, "attachments");
});

test.describe("attachment downloads", () => {
  for (const [label, size] of [["1440", DESKTOP], ["390", PHONE]] as const) {
    test(`each listed file downloads in this tab, with its own name and a new link per click, at ${label}`, async ({ page, context }) => {
      await page.setViewportSize(size);
      const t = tag();
      const [subject] = await shape("withAttachments", { tag: t });
      await page.goto("/");
      await openConversation(page, subject!);
      const popups: string[] = [];
      context.on("page", (p) => popups.push(p.url()));
      const links: string[] = [];
      page.on("request", (r) => {
        if (/\/attachments\/\d+$/.test(new URL(r.url()).pathname)) links.push(r.url());
      });
      const csv = thread(page).getByRole("button", { name: /^Download tutor-roster\.csv, \d+ B$/ });
      await expect(csv).toBeVisible();
      await shot(page, `attachments-download-${label}`, thread(page).locator(".message-files"));

      for (let click = 1; click <= 2; click++) {
        const fileRequest = page.waitForRequest((r) => new URL(r.url()).pathname === "/local-dev/download");
        const [download] = await Promise.all([page.waitForEvent("download"), csv.click()]);
        expect(download.page()).toBe(page);
        expect(download.suggestedFilename()).toBe("tutor-roster.csv");
        expect(readFileSync(await download.path(), "utf8")).toBe("name,subject,availability\nTutor A,Math,Mon\nTutor B,Reading,Wed\n");
        expect(await (await fileRequest).headerValue("referer"), "the signed link is followed without a referrer").toBeNull();
        expect(links, "a new link on every click").toHaveLength(click);
      }
      const [pdf] = await Promise.all([page.waitForEvent("download"), thread(page).getByRole("button", { name: /^Download Riverbend budget 2027\.pdf, / }).click()]);
      expect(pdf.suggestedFilename()).toBe("Riverbend budget 2027.pdf");
      expect(readFileSync(await pdf.path(), "latin1")).toMatch(/^%PDF-1\.4/);
      expect(popups, "no new tab or window").toEqual([]);
      expect(context.pages()).toHaveLength(1);
      await expect(page).toHaveURL(/\/c\//);
      await expect(thread(page).getByRole("alert")).toHaveCount(0);
      await noPageOverflow(page, `attachments at ${label}`);
    });
  }
});

test.describe("replies in other languages", () => {
  test("a Spanish plain-text reply: the row and the pane show the new text, with the El … escribió: block folded", async ({ page }) => {
    const t = tag();
    const [subject] = await shape("spanishReply", { tag: t });
    await page.goto("/");
    await expect(row(page, subject!).locator(".bp-row-snippet")).toHaveText("Perfecto, el jueves a las 4 nos viene bien. Llevaré la lista de voluntarios del banco de alimentos. Lucía");
    await openConversation(page, subject!);
    const text = thread(page).locator(".mail-text").first();
    await expect(text).toContainText("Llevaré la lista de voluntarios");
    await expect(text).not.toContainText("escribió:");
    await expect(text).not.toContainText("Gracias por escribirnos");
    await shot(page, "spanish-reply-folded");
    await thread(page).getByRole("button", { name: "Show quoted text" }).click();
    await expect(thread(page).locator(".mail-text-quoted")).toContainText("escribió:");
    await expect(thread(page).locator(".mail-text-quoted")).toContainText("> Gracias por escribirnos.");
    await shot(page, "spanish-reply-unfolded");
  });
});

test.describe("subjects and list rows", () => {
  test("long, prefixed, emoji and empty subjects and a batch of 13 notices keep one line per row at 1440 and 390", async ({ page }) => {
    const t = tag();
    const batch = await shape("noticeBatch", { count: 13, tag: t });
    const [long] = await shape("longSubject", { tag: t });
    const prefixed = await shape("prefixedSubjects", { tag: t });
    const [emoji] = await shape("emojiSubject", { tag: t });
    await shape("emptySubject", { tag: t });
    const [japanese] = await shape("japanese", { tag: t });

    for (const size of [DESKTOP, PHONE]) {
      await page.setViewportSize(size);
      await page.goto("/");
      const at = `${size.width}px`;
      // The batch stays 13 separate conversations, in 13 rows.
      await expect(page.getByRole("button", { name: new RegExp(escape(batch[0]!)) })).toHaveCount(13);
      for (const s of [long!, ...prefixed, emoji!, japanese!]) await expect(row(page, s), `${at}: ${s}`).toBeVisible();

      const short = await row(page, emoji!).boundingBox();
      for (const s of [long!, japanese!, batch[0]!]) {
        const r = row(page, s);
        const box = await r.boundingBox();
        expect(box!.height, `${at}: "${s.slice(0, 30)}…" row is as tall as a one-line row`).toBe(short!.height);
        const text = r.locator(".bp-row-text");
        await expect(text).toHaveCSS("text-overflow", "ellipsis");
        await expect(text).toHaveCSS("white-space", "nowrap");
        const clipped = await text.evaluate((el) => el.scrollWidth > el.clientWidth);
        expect(clipped, `${at}: "${s.slice(0, 30)}…" ends in an ellipsis`).toBe(true);
      }
      // An empty subject shows as "(no subject)", apart from the excerpt.
      const empty = row(page, `designers this semester? I have a portfolio I can share. ${t}`);
      await expect(empty.locator(".bp-row-subject")).toHaveText("(no subject)");
      await expect(empty.locator(".bp-row-snippet")).toHaveText(`Hi, is the club still looking for designers this semester? I have a portfolio I can share. ${t}`);
      await expect(row(page, emoji!).locator(".bp-row-subject")).toHaveText(emoji!);
      await noPageOverflow(page, at);
      await shot(page, `list-batch-long-subject-${size.width}`);
    }
  });

  test("a non-English message reads in full, and its subject heads the conversation", async ({ page }) => {
    const t = tag();
    const [spanish] = await shape("spanish", { tag: t });
    const [japanese] = await shape("japanese", { tag: t });
    await page.goto("/");
    await expect(row(page, spanish!).locator(".bp-row-snippet")).toHaveText(/^Hola equipo de Blueprint: Somos la Asociación Vecinal Las Lomas/);
    await openConversation(page, japanese!);
    await expect(thread(page).locator(".mail-text").first()).toContainText("架空の団体「さくらが丘こども食堂」");
    await page.setViewportSize(PHONE);
    await noPageOverflow(page, "Japanese conversation at 390");
    await shot(page, "non-english-390");
  });
});

test.describe("automatic mail", () => {
  test("an out-of-office reply joins our conversation, keeps it Waiting and marks it unread", async ({ page }) => {
    const t = tag();
    const subject = `Next steps for your Blueprint project ${t}`;
    const sent = await callApi<{ conversation: { id: string; status: string } }>("bob", "POST", "/compose", {
      mailboxId: "hello",
      requestKey: randomUUID(),
      subject,
      to: [{ address: "tomas@riverbend.example.org", name: "Tomás Rivera" }],
      cc: [],
      html: "<p>Hi Tomás, here are our next steps.</p>",
    });
    expect(sent.status).toBe(200);
    expect(sent.body.conversation.status).toBe("waiting");
    const ours = outbox()
      .find((m) => m.includes(subject))
      ?.match(/^Message-ID:\s*(<[^>]+>)/im)?.[1];
    expect(ours, "our Message-ID").toBeTruthy();
    await shape("outOfOffice", { inReplyTo: ours, originalSubject: subject });

    const list = await callApi<{ conversations: { id: string; subject: string; status: string; messageCount: number; unread: boolean }[] }>("alice", "GET", "/conversations?view=all&limit=100");
    expect(list.body.conversations.filter((c) => c.subject === subject)).toEqual([
      expect.objectContaining({ id: sent.body.conversation.id, status: "waiting", messageCount: 2, unread: true }),
    ]);
    const needs = await callApi<{ conversations: { subject: string }[] }>("alice", "GET", "/conversations?view=needs_response&limit=100");
    expect(needs.body.conversations.map((c) => c.subject)).not.toContain(subject);
    await page.goto("/?view=unread");
    await expect(row(page, subject).locator(".bp-row-snippet")).toHaveText(/^I’m away until January 4/);
    await openConversation(page, subject);
    await expect(thread(page).getByText(/I’m away until January 4/)).toBeVisible();
    await expect(thread(page).getByRole("button", { name: /^Status: Waiting/ })).toBeVisible();
  });

  test("a form platform's notice is a Needs response conversation of its own", async ({ page }) => {
    const t = tag();
    const [subject] = await shape("formNotification", { tag: t });
    await page.goto("/?view=needs_response");
    await expect(row(page, subject!).locator(".bp-row-snippet")).toHaveText(
      "Your form Project interest form has a new response. Organization Oak Hollow Animal Rescue (fictional) Need Adoption listings that volunteers can update View all responses",
    );
  });
});
