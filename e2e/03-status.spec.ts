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
