import type { Locator, Page, Route } from "@playwright/test";
import { actAs, API_URL, callApi, expect, inbound, openConversation, outbox, tag, test, thread } from "./support";

type Profile = { sub: string; name: string; role?: string; photoUrl?: string; onboardedAt?: string };
type Me = { profile: Profile };
type Sig = { name: string; html: string; isDefault: boolean };
type Ticket = { uploadId: string; url: string; fields: Record<string, string> };

const SVG = '<svg xmlns="http://www.w3.org/2000/svg" width="64" height="64"><circle cx="32" cy="32" r="30"/></svg>';

/** A real PNG, drawn by the browser: a two-colour square, wider than tall so the crop is exercised. */
async function pngFile(page: Page): Promise<Buffer> {
  const dataUrl = await page.evaluate(() => {
    const c = document.createElement("canvas");
    c.width = 900;
    c.height = 600;
    const ctx = c.getContext("2d")!;
    ctx.fillStyle = "rgb(0, 104, 204)";
    ctx.fillRect(0, 0, 900, 600);
    ctx.fillStyle = "rgb(255, 214, 102)";
    ctx.fillRect(300, 150, 300, 300);
    return c.toDataURL("image/png");
  });
  return Buffer.from(dataUrl.split(",")[1]!, "base64");
}

/** Refuses creating a signature (422); other signature calls go through. */
async function refuseSignature(route: Route) {
  if (route.request().method() !== "POST") return route.fallback();
  await route.fulfill({ status: 422, json: { error: { code: "invalid", message: "Test signature refusal" } } });
}

/** Refuses updating a signature (500); other signature calls go through. */
async function refuseSignatureUpdate(route: Route) {
  if (route.request().method() !== "PUT") return route.fallback();
  await route.fulfill({ status: 500, json: { error: { code: "internal", message: "Test signature refusal" } } });
}

/** The suggestions popover sits wholly above its chip, inside the window, without covering it. */
async function expectAbove(pop: Locator, chip: Locator) {
  await expect(pop).toBeVisible();
  await expect.poll(async () => {
    const [p, c] = await Promise.all([pop.boundingBox(), chip.boundingBox()]);
    return Boolean(p && c && p.y >= 0 && p.y + p.height <= c.y + 0.5);
  }).toBe(true);
  // The chip is still what's under the pointer at its centre.
  expect(
    await chip.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return el.contains(document.elementFromPoint(r.x + r.width / 2, r.y + r.height / 2));
    }),
  ).toBe(true);
}

test("welcome card: Finish saves the role and adds the Blueprint signature as the default", async ({ page, allowConsole }) => {
  allowConsole(/422/);
  await actAs(page, "bob");
  await page.goto("/");
  const card = page.getByRole("region", { name: "Welcome to Blueprint Mail" });
  await expect(card).toBeVisible();
  // It sits in the page: no dialog, no backdrop, and the inbox around it stays usable.
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.getByRole("navigation", { name: "Mailboxes" })).toBeVisible();
  await expect(page.getByRole("main", { name: "Welcome" })).toBeVisible();

  await expect(card.getByLabel("Name")).toHaveValue("Bob Ruiz");
  await expect(card.getByLabel("Name")).toHaveAttribute("readonly", "");
  const role = card.getByRole("textbox", { name: "Role" });
  await expect(role).not.toBeFocused();
  await expect(role).toHaveAttribute("placeholder", "VP of Outreach");

  await card.getByRole("button", { name: "Finish" }).click();
  await expect(card.getByText("Add your role, such as VP of Outreach.")).toBeVisible();

  await role.fill("Treasurer");
  const preview = card.getByRole("figure");
  await expect(preview).toContainText("Bob Ruiz (Stevens Blueprint) <hello@sitblueprint.com>");
  await expect(preview).toContainText("Treasurer");

  // If the signature can't be added, the card stays with the reason, and stays until it's done.
  await page.route("**/api/signatures", refuseSignature);
  await card.getByRole("button", { name: "Finish" }).click();
  await expect(card.getByRole("alert")).toHaveText("Your role is saved, but your signature wasn’t added. Choose Finish to try again.");
  await expect(card).toBeVisible();
  const halfway = (await callApi<Me>("bob", "GET", "/me")).body;
  expect(halfway.profile.role).toBe("Treasurer");
  expect(halfway.profile.onboardedAt).toBeFalsy();
  await page.reload();
  await expect(card).toBeVisible();
  await expect(role).toHaveValue("Treasurer");
  await page.unroute("**/api/signatures", refuseSignature);

  await card.getByRole("button", { name: "Finish" }).click();
  await expect(card).toBeHidden();

  const me = (await callApi<Me>("bob", "GET", "/me")).body;
  expect(me.profile.role).toBe("Treasurer");
  expect(me.profile.onboardedAt).toBeTruthy();
  const sigs = (await callApi<Sig[]>("bob", "GET", "/signatures")).body;
  expect(sigs).toHaveLength(1);
  expect(sigs[0]).toMatchObject({ name: "Blueprint signature", isDefault: true });
  expect(sigs[0]!.html).toMatch(/<strong style="font-weight:600">Bob Ruiz<\/strong><br ?\/?>Treasurer/);
  expect(sigs[0]!.html).toContain('href="https://sitblueprint.com/"');

  await page.reload();
  await expect(page.getByRole("button", { name: /^All mailboxes/ })).toBeVisible();
  await expect(page.getByRole("region", { name: "Welcome to Blueprint Mail" })).toHaveCount(0);
});

test("welcome card: Skip marks it done without a role or signature, and it's offered once after a send", async ({ page }) => {
  const t = tag();
  await actAs(page, "dana");
  await page.goto("/");
  const card = page.getByRole("region", { name: "Welcome to Blueprint Mail" });
  await card.getByRole("button", { name: "Skip for now" }).click();
  await expect(card).toBeHidden();

  const me = (await callApi<Me>("dana", "GET", "/me")).body;
  expect(me.profile.onboardedAt).toBeTruthy();
  expect(me.profile.role).toBeUndefined();
  expect((await callApi<Sig[]>("dana", "GET", "/signatures")).body).toHaveLength(0);

  // The first send afterwards offers the card again, without taking focus or holding up the send.
  await page.getByRole("button", { name: "New email" }).first().click();
  const dialog = page.getByRole("region", { name: "New email" });
  await expect(dialog.getByLabel("To", { exact: true })).toBeFocused();
  await page.keyboard.type("volunteer.lead@example.org");
  await page.keyboard.press("Enter");
  await dialog.getByPlaceholder("Subject").fill(`Volunteer shifts ${t}`);
  await dialog.getByRole("textbox", { name: "Message" }).click();
  await page.keyboard.type("Thanks for the shift list.");
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dialog).toBeHidden();
  expect(outbox().filter((m) => m.includes(`Volunteer shifts ${t}`))).toHaveLength(1);
  const again = page.getByRole("region", { name: "Add your role" });
  await expect(again).toBeVisible();
  await again.getByRole("button", { name: "Not now" }).click();
  await expect(again).toBeHidden();

  await page.reload();
  await expect(page.getByRole("button", { name: /^All mailboxes/ })).toBeVisible();
  await expect(page.getByRole("region", { name: /Welcome to Blueprint Mail|Add your role/ })).toHaveCount(0);
});

test("photo: a PNG shows beside your name and your reply; an SVG named .png is refused", async ({ page }) => {
  const t = tag();
  const subject = `Robotics club photo ${t}`;
  await inbound({ from: "Lena Example <lena@example.org>", subject, text: "Could Blueprint help with our sign-up page?" });

  await page.goto("/settings/profile");
  await expect(page.getByRole("heading", { name: "Profile" })).toBeVisible();
  const photo = page.getByRole("region", { name: "Your photo" });
  await expect(photo.getByText("PNG or JPG, up to 1 MB. Your team sees it next to your replies.")).toBeVisible();

  // An SVG renamed to .png: refused before anything uploads.
  await photo.getByLabel("Photo file").setInputFiles({ name: "photo.png", mimeType: "image/png", buffer: Buffer.from(SVG) });
  await expect(photo.getByRole("alert")).toHaveText("That file isn’t a PNG or JPG. Choose a photo saved as PNG or JPG.");
  expect((await callApi<Me>("alice", "GET", "/me")).body.profile.photoUrl).toBeUndefined();

  // The mail service refuses it too, if a client skips that check.
  const ticket = (await callApi<Ticket>("alice", "POST", "/me/photo/upload", { contentType: "image/png", size: SVG.length })).body;
  const form = new FormData();
  for (const [k, v] of Object.entries(ticket.fields)) form.append(k, v);
  form.append("file", new Blob([SVG], { type: "image/png" }), "photo.png");
  expect((await fetch(ticket.url, { method: "POST", body: form })).ok).toBe(true);
  expect((await callApi("alice", "POST", "/me/photo/confirm", { uploadId: ticket.uploadId })).status).toBe(422);

  // A real PNG.
  await photo.getByLabel("Photo file").setInputFiles({ name: "me.png", mimeType: "image/png", buffer: await pngFile(page) });
  await expect(photo.getByRole("button", { name: "Change photo" })).toBeVisible();
  await expect(photo.getByRole("alert")).toHaveCount(0);
  const saved = (await callApi<Me>("alice", "GET", "/me")).body.profile.photoUrl;
  expect(saved).toContain(`${API_URL}/local-dev/view`);
  // Redrawn to a 512 px square before upload.
  const size = await page.evaluate(async (url) => {
    const img = new Image();
    img.src = url;
    await img.decode();
    return [img.naturalWidth, img.naturalHeight];
  }, saved!);
  expect(size).toEqual([512, 512]);

  const sidebarPhoto = page.getByRole("button", { name: /^Account:/ }).locator("img");
  await expect(sidebarPhoto).toHaveAttribute("src", /\/local-dev\/view/);
  expect(await sidebarPhoto.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

  // Reply, and the photo shows beside it in the conversation.
  await page.goto("/");
  await openConversation(page, subject);
  const reply = thread(page).getByRole("region", { name: "Reply" });
  await reply.getByRole("textbox", { name: "Reply" }).click();
  await page.keyboard.type(`Yes, happy to help (${t}).`);
  await reply.getByRole("button", { name: "Send and resolve" }).click();
  await expect(reply.getByText("Sent and resolved")).toBeVisible();
  // The body renders in a sandboxed frame; the newest outbound message is this reply.
  const mine = thread(page).locator('article.message[data-direction="outbound"]').last();
  const replyPhoto = mine.locator(".message-head .bp-avatar img");
  await expect(replyPhoto).toHaveAttribute("src", /\/local-dev\/view/);
  expect(await replyPhoto.evaluate((img: HTMLImageElement) => img.complete && img.naturalWidth > 0)).toBe(true);

  // Remove puts initials back.
  await page.goto("/settings/profile");
  await page.getByRole("region", { name: "Your photo" }).getByRole("button", { name: "Remove" }).click();
  await expect(page.getByRole("region", { name: "Your photo" }).getByRole("button", { name: "Add a photo" })).toBeVisible();
  expect((await callApi<Me>("alice", "GET", "/me")).body.profile.photoUrl).toBeUndefined();
});

/** The text of a sent message's MIME, with quoted-printable soft breaks and escapes undone. */
function mimeText(mime: string): string {
  return Buffer.from(mime.replace(/=\r?\n/g, "").replace(/=([0-9A-F]{2})/g, (_, h: string) => String.fromCharCode(parseInt(h, 16))), "latin1").toString(
    "utf8",
  );
}

test("fill-ins: a reply from a template fills what's known, offers suggestions, and won't send until every chip is filled", async ({ page }) => {
  const t = tag();
  const subject = `Pantry software ${t}`;
  await inbound({
    mailboxId: "npo",
    from: "Priya Raman <priya@harbor-food-bank.example.org>",
    subject,
    text: "We heard Blueprint builds tools for nonprofits.",
  });
  await page.goto("/");
  await openConversation(page, subject);
  const reply = thread(page).getByRole("region", { name: "Reply" });
  const body = reply.getByRole("textbox", { name: "Reply" });
  await body.click();

  await reply.getByRole("button", { name: "Insert template" }).click();
  await page.keyboard.type("NPO cold introduction");
  await page.keyboard.press("Enter");
  // Known fill-ins are filled at once: the recipient's first name, the sender's name and role.
  await expect(body).toContainText("Hi Priya,");
  await expect(body).toContainText("My name is Alice Ng, and I’m the Events Lead of Stevens Blueprint");

  // The rest are chips. The first takes focus, with its suggestions in a small popover right above
  // it, where the member is already looking. It may cover the line above, never the chip.
  const org = page.getByRole("combobox", { name: "Fill in: organization" });
  await expect(org).toBeFocused();
  const suggestions = page.getByRole("listbox", { name: "Which organization?" });
  await expect(suggestions.getByRole("option")).toHaveText(["Harbor Food Bank"]);
  const pop = page.getByRole("group", { name: "Which organization?" });
  await expectAbove(pop, org);
  // No backdrop: the rest of the page stays as it was.
  await expect(page.getByRole("dialog")).toHaveCount(0);

  // Tab and Shift+Tab move between chips without filling them.
  await page.keyboard.press("Tab");
  const specific = page.getByRole("combobox", { name: "Fill in: one specific thing about their work" });
  await expect(specific).toBeFocused();
  await page.keyboard.press("Shift+Tab");
  await expect(org).toBeFocused();

  // A suggestion fills it in and moves on.
  await suggestions.getByRole("option", { name: "Harbor Food Bank" }).click();
  await expect(body).toContainText("We recently came across Harbor Food Bank and were inspired by");
  await expect(specific).toBeFocused();
  // A descriptive one has no suggestions: type it.
  await page.keyboard.type("your weekend grocery deliveries");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "Fill in: a tool idea for them, such as a volunteer sign-up site" })).toBeFocused();
  await page.keyboard.type("a delivery sign-up site");
  await page.keyboard.press("Enter");
  await expect(page.getByRole("combobox", { name: "Fill in: a task that takes up their staff’s time" })).toBeFocused();

  // Send stops while chips are left, says how many, and opens the first.
  await reply.getByRole("button", { name: "Send and resolve" }).click();
  await expect(reply.getByRole("status").filter({ hasText: "fill-ins left" })).toHaveText("2 fill-ins left");
  await expect(page.getByRole("combobox", { name: "Fill in: a task that takes up their staff’s time" })).toBeFocused();
  expect(outbox().filter((m) => m.includes(subject))).toHaveLength(0);

  await page.keyboard.type("volunteer scheduling");
  await page.keyboard.press("Tab");
  const link = page.getByRole("combobox", { name: "Fill in: link" });
  await expect(link).toBeFocused();
  await expect(reply.getByRole("status").filter({ hasText: "left" })).toHaveText("1 fill-in left");
  // A link is checked where it's typed; the problem and the offer to save it show above the chip.
  await page.keyboard.type("http://cal.example.com/alice");
  await page.keyboard.press("Enter");
  const linkPop = page.getByRole("group", { name: "Your booking link?" });
  await expect(linkPop.getByText("Use a link that starts with https://.")).toBeVisible();
  await expect(linkPop.getByRole("checkbox", { name: "Save as my booking link" })).toBeVisible();
  await expectAbove(linkPop, link);
  await link.fill("cal.example.com/alice");
  await page.getByRole("checkbox", { name: "Save as my booking link" }).check();
  await link.press("Enter");
  await expect(link).toBeHidden();
  await expect(body).toContainText("using this link: https://cal.example.com/alice");
  await expect.poll(async () => (await callApi<Me & { profile: { bookingLink?: string } }>("alice", "GET", "/me")).body.profile.bookingLink).toBe(
    "https://cal.example.com/alice",
  );

  await reply.getByRole("button", { name: "Send and resolve" }).click();
  await expect(reply.getByText("Sent and resolved")).toBeVisible();
  const sent = outbox().filter((m) => m.includes(subject)).map(mimeText);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain("Harbor Food Bank");
  expect(sent[0]).toContain("https://cal.example.com/alice");
  expect(sent[0]).not.toMatch(/data-fill-in|\[organization\]|\[link\]/);
});

test("fill-ins: an unfilled chip in the subject blocks sending too", async ({ page }) => {
  const t = tag();
  await page.goto("/");
  await page.getByRole("button", { name: "New email" }).first().click();
  const dialog = page.getByRole("region", { name: "New email" });
  await expect(dialog.getByLabel("To", { exact: true })).toBeFocused();
  await page.keyboard.type(`director.${t}@riverside.example.org`);
  await page.keyboard.press("Enter");
  await dialog.getByRole("textbox", { name: "Message" }).click();
  await dialog.getByRole("button", { name: "Insert template" }).click();
  await page.keyboard.type("NPO partnership accepted");
  await page.keyboard.press("Enter");

  // The subject's fill-in comes first.
  const subjectOrg = dialog.getByRole("group", { name: "Subject" }).getByRole("combobox", { name: "Fill in: organization" });
  await expect(subjectOrg).toBeFocused();
  await page.keyboard.press("Tab");
  // No display name, so [their name] is a chip with nothing to suggest.
  await expect(page.getByRole("combobox", { name: "Fill in: their name" })).toBeFocused();
  await page.keyboard.type("Rosa");
  await page.keyboard.press("Enter");
  // Enter takes the highlighted first suggestion: the organisation read from the address, then the dates.
  await expect(page.getByRole("listbox", { name: "Which organization?" }).getByRole("option")).toHaveText(["Riverside"]);
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: "Which academic year?" })).toBeVisible();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("listbox", { name: "Which month?" })).toBeVisible();
  await page.keyboard.press("Enter");
  // Only the subject's chip is left, and it has focus again.
  await expect(subjectOrg).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("listbox", { name: "Which organization?" })).toBeHidden();
  await expect(dialog).toBeVisible();

  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dialog.getByRole("status").filter({ hasText: "left" })).toHaveText("1 fill-in left");
  await expect(subjectOrg).toBeFocused();
  expect(outbox().filter((m) => m.includes(`director.${t}`))).toHaveLength(0);

  await page.keyboard.press("Enter");
  await expect(dialog.getByPlaceholder("Subject")).toHaveValue("Blueprint Partnership with Riverside");
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dialog).toBeHidden();
  const sent = outbox().filter((m) => m.includes(`director.${t}`)).map(mimeText);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain("Subject: Blueprint Partnership with Riverside");
  expect(sent[0]).toContain("Dear Rosa,");
});

test("fill-ins: brackets the member types are text and never block sending", async ({ page }) => {
  const t = tag();
  await page.goto("/");
  await page.getByRole("button", { name: "New email" }).first().click();
  const dialog = page.getByRole("region", { name: "New email" });
  await expect(dialog.getByLabel("To", { exact: true })).toBeFocused();
  await page.keyboard.type("board@example.org");
  await page.keyboard.press("Enter");
  await dialog.getByPlaceholder("Subject").fill(`Minutes [1] ${t}`);
  await dialog.getByRole("textbox", { name: "Message" }).click();
  await page.keyboard.type("See item [1] and [their name] below.");
  await expect(page.getByRole("combobox")).toHaveCount(0);
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dialog).toBeHidden();
  const sent = outbox().filter((m) => m.includes(`Minutes [1] ${t}`)).map(mimeText);
  expect(sent).toHaveLength(1);
  expect(sent[0]).toContain("See item [1] and [their name] below.");
});

test("templates: edit one in place from the picker, and save an email as a new one, without losing the draft", async ({ page }) => {
  const t = tag();
  const name = `Thank-you note ${t}`;
  expect((await callApi("alice", "POST", "/templates", { name, html: "<p>Thank you for meeting with us.</p>" })).status).toBe(200);
  await page.goto("/");
  await page.getByRole("button", { name: "New email" }).first().click();
  const dialog = page.getByRole("region", { name: "New email" });
  await expect(dialog.getByLabel("To", { exact: true })).toBeFocused();
  await dialog.getByPlaceholder("Subject").fill(`Draft ${t}`);
  const message = dialog.getByRole("textbox", { name: "Message" });
  await message.click();
  await page.keyboard.type("A draft that must survive.");

  // Edit, inside the picker: no dialog opens over the email.
  await dialog.getByRole("button", { name: "Insert template" }).click();
  await page.keyboard.type(name);
  await page.getByRole("button", { name: `Edit ${name}` }).click();
  await expect(page.getByRole("heading", { name: `Edit “${name}”` })).toBeVisible();
  // It opens in the picker's own box: nothing dims the page, and the email is still there beside it.
  await expect(page.locator(".bp-scrim")).toHaveCount(0);
  await expect(dialog).toBeVisible();
  await page.getByLabel("Subject (optional)").fill(`Thanks from Blueprint ${t}`);
  await page.getByRole("button", { name: "Save template" }).click();
  // Back to the list, which shows the change.
  await expect(page.getByRole("combobox", { name: "Search templates" })).toBeFocused();
  await expect(page.getByRole("option", { name: new RegExp(`Thanks from Blueprint ${t}`) })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(message).toContainText("A draft that must survive.");
  const templates = (await callApi<{ name: string; subject?: string; html: string }[]>("alice", "GET", "/templates")).body;
  expect(templates.find((x) => x.name === name)?.subject).toBe(`Thanks from Blueprint ${t}`);

  // Save as template: a name field in the composer, no dialog.
  await dialog.getByRole("button", { name: "More options" }).click();
  await page.getByRole("menuitem", { name: "Save as template" }).click();
  const nameField = dialog.getByRole("textbox", { name: "Template name" });
  await expect(nameField).toBeFocused();
  await nameField.fill(`Survivor ${t}`);
  await nameField.press("Enter");
  await expect(nameField).toBeHidden();
  await expect(dialog.getByRole("status").filter({ hasText: "Saved as" })).toHaveText(`Saved as “Survivor ${t}”`);
  const after = (await callApi<{ name: string; subject?: string; html: string }[]>("alice", "GET", "/templates")).body;
  expect(after.find((x) => x.name === `Survivor ${t}`)).toMatchObject({ subject: `Draft ${t}` });
  expect(after.find((x) => x.name === `Survivor ${t}`)?.html).toContain("A draft that must survive.");
  await expect(message).toContainText("A draft that must survive.");
});

/** Bob's Blueprint signature, as the API stores it. */
async function bobsBlueprintSignature() {
  const list = (await callApi<(Sig & { id: string })[]>("bob", "GET", "/signatures")).body;
  return list.find((s) => s.name === "Blueprint signature")!;
}
const roleLine = (role: string) => new RegExp(`<strong style="font-weight:600">Bob Ruiz</strong><br ?/?>${role}<`);

test("profile: saving a new role updates the Blueprint signature, and an out-of-date one can be updated", async ({ page, allowConsole }) => {
  allowConsole(/500/);
  // Bob finished the welcome card above: role Treasurer, with the Blueprint signature as his default.
  expect((await bobsBlueprintSignature()).html).toMatch(roleLine("Treasurer"));

  await actAs(page, "bob");
  await page.goto("/settings/profile");
  const role = page.getByRole("textbox", { name: "Role" });
  await role.fill("VP of Finance");
  await page.getByRole("button", { name: "Save role" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Role saved" })).toHaveText("Role saved. Your signature shows it now.");
  await expect.poll(async () => (await bobsBlueprintSignature()).html).toMatch(roleLine("VP of Finance"));
  expect((await bobsBlueprintSignature()).isDefault).toBe(true);

  // A signature still showing an older role (saved before signatures followed the role) offers an update.
  const sig = await bobsBlueprintSignature();
  await callApi("bob", "PUT", `/signatures/${sig.id}`, { name: sig.name, html: sig.html.replace("VP of Finance", "Treasurer"), isDefault: true });
  await page.reload();
  const notice = page.getByText("Your signature still says “Treasurer”.");
  await expect(notice).toBeVisible();
  await page.getByRole("button", { name: "Update signature" }).click();
  await expect(notice).toBeHidden();
  await expect(page.getByRole("heading", { name: "Signature preview" })).toBeFocused();
  await expect.poll(async () => (await bobsBlueprintSignature()).html).toMatch(roleLine("VP of Finance"));

  // If the signature can't be updated, the role still saves and the reason shows.
  await page.route("**/api/signatures/*", refuseSignatureUpdate);
  await role.fill("Treasurer");
  await page.getByRole("button", { name: "Save role" }).click();
  await expect(page.getByRole("alert")).toHaveText("Your role was saved, but your signature wasn’t updated. Reload the page to try again.");
  expect((await callApi<Me>("bob", "GET", "/me")).body.profile.role).toBe("Treasurer");
  await page.unroute("**/api/signatures/*", refuseSignatureUpdate);
  await page.reload();
  await page.getByRole("button", { name: "Update signature" }).click();
  await expect.poll(async () => (await bobsBlueprintSignature()).html).toMatch(roleLine("Treasurer"));

  // A signature changed by hand is left as it is.
  const original = (await bobsBlueprintSignature()).html;
  const edited = original.replace("sitblueprint.com</a>", "sitblueprint.com</a> · he/him");
  await callApi("bob", "PUT", `/signatures/${sig.id}`, { name: sig.name, html: edited, isDefault: true });
  await page.reload();
  await role.fill("VP of Finance");
  await page.getByRole("button", { name: "Save role" }).click();
  await expect(page.getByRole("status").filter({ hasText: "Role saved" })).toHaveText("Role saved");
  expect((await bobsBlueprintSignature()).html).toMatch(roleLine("Treasurer"));
  expect((await bobsBlueprintSignature()).html).toContain("he/him");
  await expect(page.getByText(/Your signature still says/)).toHaveCount(0);

  // Leaves Bob as the welcome card set him up, for any test after this one.
  await callApi("bob", "PUT", `/signatures/${sig.id}`, { name: sig.name, html: original, isDefault: true });
  await callApi("bob", "PUT", "/me/profile", { role: "Treasurer" });
});
