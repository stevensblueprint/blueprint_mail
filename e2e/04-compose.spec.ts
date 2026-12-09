import { callApi, expect, outbox, tag, test } from "./support";

test("compose a new email to an example.org address", async ({ page }) => {
  const t = tag();
  const subject = `Hackathon judging invite ${t}`;

  await page.goto("/");
  await page.getByRole("button", { name: "New email" }).first().click();
  const dialog = page.getByRole("region", { name: "New email" });
  await expect(dialog).toBeVisible();
  // Focus starts in To.
  await expect(dialog.getByRole("combobox", { name: "To" }).or(dialog.getByLabel("To", { exact: true }))).toBeFocused();
  await page.keyboard.type("judge.taylor@example.org");
  await page.keyboard.press("Enter");
  await dialog.getByPlaceholder("Subject").fill(subject);
  await dialog.getByRole("textbox", { name: "Message" }).click();
  await page.keyboard.type(`Would you judge our spring hackathon? (${t})`);
  await dialog.getByRole("button", { name: "Send", exact: true }).click();
  await expect(dialog).toBeHidden();

  const mime = outbox().filter((m) => m.includes(subject));
  expect(mime).toHaveLength(1);
  expect(mime[0]).toMatch(/^To: .*judge\.taylor@example\.org/m);

  const sent = await callApi<{ conversations: { subject: string; lastDirection: string }[] }>("alice", "GET", "/conversations?view=sent");
  expect(sent.body.conversations.find((c) => c.subject === subject)?.lastDirection).toBe("outbound");
  await page.getByRole("tab", { name: /^Sent/ }).click();
  await expect(page.getByRole("button", { name: new RegExp(subject) })).toBeVisible();
});

test("new email opens in the reading pane, with nothing dimmed, and its draft survives opening a conversation", async ({ page }) => {
  const t = tag();
  await page.goto("/");
  await page.getByRole("button", { name: "New email" }).first().click();
  const pane = page.getByRole("main", { name: "New email" }).getByRole("region", { name: "New email" });
  await expect(pane.getByLabel("To", { exact: true })).toBeFocused();
  await expect(page.getByRole("dialog")).toHaveCount(0);
  await expect(page.locator(".bp-scrim")).toHaveCount(0);
  // The list stays usable beside it.
  await pane.getByPlaceholder("Subject").fill(`Orientation packet ${t}`);

  await page.locator(".bp-row").first().click();
  await expect(pane).toBeHidden();
  await expect(page.getByRole("main", { name: "Conversation" })).toBeVisible();

  await page.getByRole("button", { name: "New email" }).first().click();
  await expect(pane.getByPlaceholder("Subject")).toHaveValue(`Orientation packet ${t}`);
  await pane.getByRole("button", { name: "Close and keep draft" }).click();
  await expect(pane).toBeHidden();
  // Back to the conversation it was opened over.
  await expect(page.getByRole("main", { name: "Conversation" })).toBeVisible();
});
