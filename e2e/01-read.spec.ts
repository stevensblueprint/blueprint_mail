import { callApi, expect, inbound, openConversation, tag, test, thread } from "./support";

test("inbox: filter Needs response, open a new email and read it", async ({ page }) => {
  const t = tag();
  const subject = `Pantry volunteer shifts ${t}`;
  await inbound({ from: "Riley Example <riley@example.com>", subject, text: `Could we meet on Thursday about the rota? (${t})` });

  await page.goto("/");
  await page.getByRole("tab", { name: /Needs response/ }).click();
  await expect(page).toHaveURL(/view=needs_response/);
  await expect(page.getByRole("tab", { name: /Needs response/ })).toHaveAttribute("aria-selected", "true");
  // The tab names the view, after the Needs response count.
  await expect(page).toHaveTitle(/^\(\d+\) Needs response · Blueprint Mail$/);

  const row = page.getByRole("button", { name: new RegExp(subject) });
  await expect(row).toHaveAttribute("data-unread", "true");
  await openConversation(page, subject);
  await expect(page).toHaveTitle(new RegExp(`^\\(\\d+\\) ${subject} · Blueprint Mail$`));

  await expect(thread(page).getByText(`Could we meet on Thursday about the rota? (${t})`)).toBeVisible();
  await expect(thread(page).getByText("Riley Example").first()).toBeVisible();
  // Opening it marked it read, in the list and in the API.
  await expect(row).toHaveAttribute("data-unread", "false");
  const list = await callApi<{ conversations: { subject: string; unread: boolean }[] }>("alice", "GET", "/conversations?view=needs_response");
  expect(list.body.conversations.find((c) => c.subject === subject)?.unread).toBe(false);
});

test("list: the unread dot sits on the avatar's centre, at one x on every row", async ({ page }) => {
  const t = tag();
  await inbound({ from: "Riley Example <riley@example.com>", subject: `Dot check ${t}`, text: `Unread (${t})` });
  const measure = () =>
    page.locator(".bp-row:has(.bp-unread-dot)").evaluateAll((rows) =>
      rows.map((r) => {
        const d = r.querySelector(".bp-unread-dot")!.getBoundingClientRect();
        const a = r.querySelector(".bp-avatar")!.getBoundingClientRect();
        return { dy: d.top + d.height / 2 - (a.top + a.height / 2), x: d.left + d.width / 2 - r.getBoundingClientRect().left };
      }),
    );

  for (const size of [{ width: 1440, height: 900 }, { width: 390, height: 844 }]) {
    await page.setViewportSize(size);
    await page.goto("/");
    await expect(page.getByRole("button", { name: new RegExp(`Dot check ${t}`) })).toBeVisible();
    const dots = await measure();
    expect(dots.length).toBeGreaterThan(0);
    for (const d of dots) expect(Math.abs(d.dy), `${size.width}px: dot centred on the avatar`).toBeLessThanOrEqual(0.5);
    expect(new Set(dots.map((d) => d.x.toFixed(1))).size, `${size.width}px: one x for every dot`).toBe(1);
  }
});
