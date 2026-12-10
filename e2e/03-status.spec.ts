import { callApi, expect, inbound, openConversation, tag, test, thread } from "./support";

test("a status change moves the conversation between views", async ({ page }) => {
  const t = tag();
  const subject = `Robotics club sponsorship ${t}`;
  await inbound({ from: "Morgan Example <morgan@example.com>", subject, text: "Is there a deadline for the spring cohort?" });

  await page.goto("/?view=needs_response");
  await openConversation(page, subject);
  const list = page.getByRole("region", { name: "All mailboxes" });
  await expect(list.getByRole("button", { name: new RegExp(subject) })).toBeVisible();

  await thread(page).getByRole("button", { name: /^Status: Needs response/ }).click();
  await page.getByRole("menuitem", { name: "Resolved" }).click();
  await expect(thread(page).getByRole("button", { name: /^Status: Resolved/ })).toBeVisible();
  await expect(page.getByRole("status").filter({ hasText: "Status changed to Resolved." })).toBeAttached();

  // It left Needs response...
  await expect(list.getByRole("button", { name: new RegExp(subject) })).toHaveCount(0);
  // ...and is under Resolved.
  await page.getByRole("tab", { name: /^Resolved/ }).click();
  await expect(list.getByRole("button", { name: new RegExp(subject) })).toBeVisible();

  const resolved = await callApi<{ conversations: { subject: string; status: string }[] }>("alice", "GET", "/conversations?view=resolved");
  expect(resolved.body.conversations.find((c) => c.subject === subject)?.status).toBe("resolved");

  // And back: Needs response again.
  await thread(page).getByRole("button", { name: /^Status: Resolved/ }).click();
  await page.getByRole("menuitem", { name: "Needs response" }).click();
  await expect(list.getByRole("button", { name: new RegExp(subject) })).toHaveCount(0);
  await page.getByRole("tab", { name: /Needs response/ }).click();
  await expect(list.getByRole("button", { name: new RegExp(subject) })).toBeVisible();
});

test("Move to Trash takes a conversation out of the inbox until someone restores it", async ({ page }) => {
  const t = tag();
  const subject = `Bake sale flyer ${t}`;
  await inbound({ from: "Morgan Example <morgan@example.com>", subject, text: "Can you share the flyer?" });

  await page.goto("/");
  await openConversation(page, subject);
  const list = page.getByRole("region", { name: "All mailboxes" });
  const row = list.getByRole("button", { name: new RegExp(subject) });
  await expect(row).toBeVisible();

  await thread(page).getByRole("button", { name: "Move to Trash" }).click();
  await expect(thread(page).getByText(/In Trash\. It’s deleted for good on /)).toBeVisible();
  await expect(row).toHaveCount(0);
  for (const view of ["Needs response", "Unread"]) {
    await page.getByRole("tab", { name: new RegExp(`^${view}`) }).click();
    await expect(row).toHaveCount(0);
  }
  // On a desktop Trash is a sidebar place for every mailbox, without the inbox tabs.
  const nav = page.getByRole("navigation");
  await nav.getByRole("button", { name: "Trash" }).click();
  await expect(nav.getByRole("button", { name: "Trash" })).toHaveAttribute("aria-current", "page");
  await expect(page.getByRole("tab")).toHaveCount(0);
  const trashList = page.getByRole("region", { name: "Trash" });
  await expect(trashList.getByRole("heading", { name: "Trash" })).toBeVisible();
  const trashedRow = trashList.getByRole("button", { name: new RegExp(subject) });
  await expect(trashedRow).toBeVisible();

  const trash = await callApi<{ conversations: { subject: string; trashedAt?: string }[] }>("alice", "GET", "/conversations?view=trash");
  expect(trash.body.conversations.find((c) => c.subject === subject)?.trashedAt).toBeTruthy();

  await thread(page).getByRole("button", { name: "Restore" }).click();
  await expect(thread(page).getByText(/In Trash\./)).toHaveCount(0);
  await expect(trashedRow).toHaveCount(0);
  await nav.getByRole("button", { name: /^All mailboxes/ }).click();
  await expect(row).toBeVisible();
});
