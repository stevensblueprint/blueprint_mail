import { callApi, expect, tag, test } from "./support";

type Sig = { id: string; name: string; html: string };

test("settings: create, edit and delete a signature", async ({ page }) => {
  const t = tag();
  const name = `Workshop lead ${t}`;
  const renamed = `Workshop lead, spring ${t}`;

  await page.goto("/settings/signatures");
  await page.getByRole("button", { name: "New signature" }).click();
  await page.getByLabel("Name").fill(name);
  await page.getByRole("textbox", { name: "Signature" }).click();
  await page.keyboard.type(`Jamie Example, workshops (${t})`);
  await page.getByRole("button", { name: "Add signature" }).click();

  const list = page.getByRole("list", { name: "Your signatures" });
  await expect(list.getByText(name, { exact: true })).toBeVisible();
  let mine = (await callApi<Sig[]>("alice", "GET", "/signatures")).body.find((s) => s.name === name);
  expect(mine?.html).toContain(`Jamie Example, workshops (${t})`);

  await list.getByRole("button", { name: `Edit ${name}` }).click();
  await page.getByLabel("Name").fill(renamed);
  await page.getByRole("button", { name: "Save signature" }).click();
  await expect(list.getByText(renamed, { exact: true })).toBeVisible();
  mine = (await callApi<Sig[]>("alice", "GET", "/signatures")).body.find((s) => s.id === mine?.id);
  expect(mine?.name).toBe(renamed);

  await list.getByRole("button", { name: `More actions for ${renamed}` }).click();
  await page.getByRole("menuitem", { name: "Delete" }).click();
  await list.getByRole("group", { name: `Delete “${renamed}”?` }).getByRole("button", { name: "Delete signature" }).click();
  await expect(list.getByText(renamed, { exact: true })).toHaveCount(0);
  const after = (await callApi<Sig[]>("alice", "GET", "/signatures")).body;
  expect(after.some((s) => s.id === mine?.id)).toBe(false);
});
