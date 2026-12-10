// @vitest-environment happy-dom
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiFailure, NetworkError, api } from "@/api/client";
import type { Template } from "@/api/types";
import { renderWithClient } from "@/test/render";
import { TemplatesSection } from "./TemplatesSection";

function template(over: Partial<Template> = {}): Template {
  const alice = { sub: "alice", name: "Alice Example" };
  return {
    id: "t1",
    name: "Sponsor thank-you",
    html: "<p>Thank you for supporting Blueprint.</p>",
    createdBy: alice,
    updatedBy: alice,
    updatedAt: new Date().toISOString(),
    version: 1,
    ...over,
  };
}

afterEach(() => vi.restoreAllMocks());

async function openDelete() {
  await userEvent.click(await screen.findByRole("button", { name: "More actions for Sponsor thank-you" }));
  await userEvent.click(await screen.findByRole("menuitem", { name: "Delete" }));
  // The confirm opens inside the row, not as a dialog.
  expect(screen.queryByRole("alertdialog")).not.toBeInTheDocument();
  return screen.findByRole("group", { name: "Delete “Sponsor thank-you”?" });
}

describe("deleting a shared template", () => {
  it("says the delete reaches everyone and can't be undone", async () => {
    vi.spyOn(api, "templates").mockResolvedValue([template()]);
    renderWithClient(<TemplatesSection />);
    const confirm = await openDelete();
    expect(confirm).toHaveTextContent("This deletes it for everyone on the E-Board. Emails already sent don’t change. You can’t undo this.");
    expect(within(confirm).getByRole("button", { name: "Delete template" })).toBeInTheDocument();
  });

  it("after a network failure the button still reads Delete template", async () => {
    vi.spyOn(api, "templates").mockResolvedValue([template()]);
    vi.spyOn(api, "deleteTemplate").mockRejectedValue(new NetworkError());
    renderWithClient(<TemplatesSection />);
    const confirm = await openDelete();
    await userEvent.click(within(confirm).getByRole("button", { name: "Delete template" }));
    expect(await within(confirm).findByRole("alert")).toHaveTextContent("Couldn’t delete the template. Check your connection and try again.");
    expect(within(confirm).getByRole("button", { name: "Delete template" })).toBeInTheDocument();
    expect(within(confirm).queryByRole("button", { name: "Delete anyway" })).not.toBeInTheDocument();
  });

  it("after someone else changed it the button reads Delete anyway, and deletes their version", async () => {
    const theirs = template({ version: 2, updatedBy: { sub: "bob", name: "Bob Example" } });
    vi.spyOn(api, "templates").mockResolvedValue([template()]);
    const del = vi
      .spyOn(api, "deleteTemplate")
      .mockRejectedValueOnce(new ApiFailure(409, "conflict", "Bob Example changed this template.", theirs))
      .mockResolvedValueOnce({ deleted: true });
    renderWithClient(<TemplatesSection />);
    const confirm = await openDelete();
    await userEvent.click(within(confirm).getByRole("button", { name: "Delete template" }));
    expect(await within(confirm).findByRole("alert")).toHaveTextContent("Bob Example changed this template just now. Delete it anyway?");
    await userEvent.click(within(confirm).getByRole("button", { name: "Delete anyway" }));
    expect(del).toHaveBeenLastCalledWith("t1", 2);
  });
});
