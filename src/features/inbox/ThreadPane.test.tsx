// @vitest-environment happy-dom
import { screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { InfiniteData } from "@tanstack/react-query";
import { afterEach, describe, expect, it, vi } from "vitest";
import { downloadHere } from "@/lib/download";
import { ApiFailure, api } from "@/api/client";
import { applySummary } from "@/api/cache";
import { keys } from "@/api/queries";
import type { ConversationSummary, ListConversationsResponse } from "@/api/types";
import { detail, mailbox, me, message, summary } from "@/test/fixtures";
import { renderWithClient, testClient } from "@/test/render";
import { ThreadPane } from "./ThreadPane";

// Following a link is the browser's job (pinned in e2e/13-inbound-shapes.spec.ts); here only the link handed to it counts.
vi.mock("@/lib/download", () => ({ downloadHere: vi.fn<(url: string) => void>() }));

const LIST_KEY = keys.list({ view: "needs_response", q: "" });

function seeded() {
  const client = testClient();
  client.setQueryData(keys.detail("hello", "c1"), detail());
  client.setQueryData<InfiniteData<ListConversationsResponse, string | undefined>>(LIST_KEY, {
    pages: [{ conversations: [summary()] }],
    pageParams: [undefined],
  });
  // Refetches after a write answer with whatever the cache holds by then.
  vi.spyOn(api, "conversation").mockImplementation(async () => client.getQueryData(keys.detail("hello", "c1")) ?? detail());
  vi.spyOn(api, "conversations").mockImplementation(async () => ({ conversations: [rowStatus(client) ?? summary()] }));
  vi.spyOn(api, "team").mockResolvedValue([]);
  return client;
}

function rowStatus(client: ReturnType<typeof testClient>): ConversationSummary | undefined {
  return client.getQueryData<InfiniteData<ListConversationsResponse>>(LIST_KEY)?.pages[0]?.conversations[0];
}

function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function renderPane(client = seeded()) {
  return renderWithClient(
    <ThreadPane
      mailboxId="hello"
      conversationId="c1"
      mailbox={mailbox}
      phone={false}
      detailsOpen={false}
      onToggleDetails={() => {}}
      onBack={() => {}}
      me={me}
      renderComposer={undefined}
      now={Date.parse("2026-12-08T15:00:00.000Z")}
    />,
    client,
  );
}

async function choose(status: string) {
  await userEvent.click(screen.getByRole("button", { name: /^Status: .*Change status$/ }));
  await userEvent.click(await screen.findByRole("menuitem", { name: status }));
}

afterEach(() => vi.restoreAllMocks());

describe("trash", () => {
  it("moves the conversation to Trash, says when it will be deleted, and restores it", async () => {
    const trashedAt = "2026-12-08T15:00:00.000Z";
    const trash = vi.spyOn(api, "trash").mockResolvedValue(summary({ version: 4, trashedAt }));
    const restore = vi.spyOn(api, "restore").mockResolvedValue(summary({ version: 5 }));
    const { client } = renderPane();

    await userEvent.click(screen.getByRole("button", { name: "Move to Trash" }));
    expect(trash).toHaveBeenCalledWith("hello", "c1", { expectedVersion: 3 });
    expect(await screen.findByText(/In Trash\. It’s deleted for good on Jan 8, 2027/)).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Move to Trash" })).toBeNull();
    expect(rowStatus(client)?.trashedAt).toBe(trashedAt);
    // The pressed button is gone: focus moves to the one that undoes it.
    await waitFor(() => expect(screen.getByRole("button", { name: "Restore" })).toHaveFocus());

    await userEvent.click(screen.getByRole("button", { name: "Restore" }));
    expect(restore).toHaveBeenCalledWith("hello", "c1", { expectedVersion: 4 });
    await waitFor(() => expect(screen.queryByText(/In Trash\./)).toBeNull());
    await waitFor(() => expect(screen.getByRole("button", { name: "Move to Trash" })).toHaveFocus());
  });

  it("announces Trash and Restore even after a status change was announced", async () => {
    vi.spyOn(api, "setStatus").mockResolvedValue(summary({ status: "waiting", version: 4 }));
    vi.spyOn(api, "trash").mockResolvedValue(summary({ status: "waiting", version: 5, trashedAt: "2026-12-08T15:00:00.000Z" }));
    renderPane();
    await choose("Waiting");
    expect(await screen.findByText("Status changed to Waiting.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: "Move to Trash" })).toBeEnabled());
    await userEvent.click(screen.getByRole("button", { name: "Move to Trash" }));
    expect(await screen.findByText("Moved to Trash.")).toBeInTheDocument();
  });

  it("says when someone else already moved it to Trash (409)", async () => {
    vi.spyOn(api, "trash").mockRejectedValue(new ApiFailure(409, "conflict", "changed", summary({ version: 4, trashedAt: "2026-12-08T15:00:00.000Z" })));
    renderPane();
    await userEvent.click(screen.getByRole("button", { name: "Move to Trash" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", "Someone else already moved this conversation to Trash.");
  });

  it("says so when someone changed the conversation first (409)", async () => {
    vi.spyOn(api, "trash").mockRejectedValue(new ApiFailure(409, "conflict", "changed", summary({ version: 4, status: "resolved" })));
    renderPane();
    await userEvent.click(screen.getByRole("button", { name: "Move to Trash" }));
    expect(await screen.findByRole("alert")).toHaveProperty("textContent", expect.stringContaining("changed while you had it open, so it wasn’t moved to Trash"));
  });
});

describe("status button", () => {
  it("shows the new status at once, in the thread and in the list, and keeps it when the API agrees", async () => {
    const answer = deferred<ConversationSummary>();
    const setStatus = vi.spyOn(api, "setStatus").mockReturnValue(answer.promise);
    const { client } = renderPane();

    await choose("Waiting");
    expect(setStatus).toHaveBeenCalledWith("hello", "c1", { status: "waiting", expectedVersion: 3 });
    expect(screen.getByRole("button", { name: /^Status: Waiting/ })).toBeDisabled();
    expect(rowStatus(client)?.status).toBe("waiting");

    answer.resolve(summary({ status: "waiting", version: 4 }));
    await waitFor(() => expect(screen.getByRole("button", { name: /^Status: Waiting/ })).toBeEnabled());
    expect(screen.getByText("Status changed to Waiting.")).toBeInTheDocument();
  });

  it("rolls back and shows the latest version when someone changed it first (409)", async () => {
    const answer = deferred<ConversationSummary>();
    vi.spyOn(api, "setStatus").mockReturnValue(answer.promise);
    const { client } = renderPane();

    await choose("Waiting");
    expect(rowStatus(client)?.status).toBe("waiting");

    const theirs = summary({ status: "resolved", version: 5 });
    client.setQueryData(keys.detail("hello", "c1"), undefined);
    vi.mocked(api.conversation).mockResolvedValue(
      detail({ status: "resolved", version: 5, history: [{ at: "2026-12-08T15:01:00.000Z", actor: { sub: "bob", name: "Bob Example" }, action: "status_changed", detail: "needs_response → resolved" }] }),
    );
    answer.reject(new ApiFailure(409, "conflict", "Version mismatch", theirs));

    expect(await screen.findByText("Bob Example already changed this to Resolved, so your change wasn’t saved.")).toBeInTheDocument();
    await waitFor(() => expect(screen.getByRole("button", { name: /^Status: Resolved/ })).toBeEnabled());
    expect(rowStatus(client)?.status).toBe("resolved");
  });

  it("rolls back to what was there when the request fails", async () => {
    const answer = deferred<ConversationSummary>();
    vi.spyOn(api, "setStatus").mockReturnValue(answer.promise);
    const { client } = renderPane();

    await choose("Resolved");
    expect(rowStatus(client)?.status).toBe("resolved");
    answer.reject(new ApiFailure(500, "internal", "Something went wrong."));

    expect(await screen.findByText(/^Couldn’t change the status\./)).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Status: Needs response/ })).toBeEnabled();
    expect(rowStatus(client)?.status).toBe("needs_response");
  });

  // A failed change undoes only itself, and never over newer state.
  it("rolls back only its own conversation's status, and not over a newer server version", async () => {
    const answer = deferred<ConversationSummary>();
    vi.spyOn(api, "setStatus").mockReturnValue(answer.promise);
    const client = seeded();
    client.setQueryData<InfiniteData<ListConversationsResponse, string | undefined>>(LIST_KEY, {
      pages: [{ conversations: [summary(), summary({ id: "c2", subject: "Food drive", status: "needs_response", version: 7 })] }],
      pageParams: [undefined],
    });
    const rows = () => client.getQueryData<InfiniteData<ListConversationsResponse>>(LIST_KEY)?.pages[0]?.conversations ?? [];
    vi.mocked(api.conversations).mockImplementation(async () => ({ conversations: rows() }));
    renderPane(client);

    await choose("Waiting");
    expect(rows()[0]?.status).toBe("waiting");
    // Meanwhile another conversation changes, and this one gets a newer server version.
    applySummary(client, summary({ id: "c2", subject: "Food drive", status: "resolved", version: 8 }));
    applySummary(client, summary({ status: "resolved", version: 4 }));
    answer.reject(new ApiFailure(500, "internal", "Something went wrong."));

    expect(await screen.findByText(/^Couldn’t change the status\./)).toBeInTheDocument();
    expect(rows().find((c) => c.id === "c2")).toMatchObject({ status: "resolved", version: 8 });
    expect(rows().find((c) => c.id === "c1")).toMatchObject({ status: "resolved", version: 4 });
  });
});

describe("API additions", () => {
  it("shows a delayed send as neutral, and a cut message by its text", async () => {
    const client = seeded();
    client.setQueryData(
      keys.detail("hello", "c1"),
      detail({
        olderMessagesCursor: "older-1",
        messages: [
          message({ id: "m1", truncated: true, text: "Cut short for size." }),
          message({ id: "m2", direction: "outbound", sendStatus: "delayed", text: "Thanks, see you Friday." }),
        ],
      }),
    );
    renderPane(client);
    const delayed = await screen.findByText("Delayed, still trying");
    expect(delayed).not.toHaveAttribute("data-bad");
    expect(screen.getAllByText(/Cut short for size\./).length).toBeGreaterThan(0);
  });
});

describe("collapsed messages", () => {
  it("preview the message's own words from the API's snippet, never its quoted history", async () => {
    const client = seeded();
    const quoted = "Sounds good, Thursday works.\n\nOn Mon, Dec 7, 2026 at 3:12 PM Stevens Blueprint <hello@sitblueprint.com> wrote:\n> Hi Priya,\n> Would Thursday at 4 work?";
    client.setQueryData(
      keys.detail("hello", "c1"),
      detail({
        messageCount: 4,
        messages: [
          message({ id: "m1", text: quoted, snippet: "Sounds good, Thursday works." }),
          message({ id: "m2", text: "Second." , snippet: "Second." }),
          message({ id: "m3", text: "Third.", snippet: "Third." }),
          message({ id: "m4", text: "Fourth.", snippet: "Fourth." }),
        ],
      }),
    );
    renderPane(client);
    const collapsed = await screen.findByRole("button", { expanded: false, name: /Priya Example/ });
    expect(collapsed).toHaveTextContent("Sounds good, Thursday works.");
    expect(collapsed).not.toHaveTextContent("wrote:");
    expect(collapsed).not.toHaveTextContent("Would Thursday at 4 work?");
  });
});

const link = (n: number) => ({ url: `http://127.0.0.1:8787/local-dev/download?n=${n}`, expiresAt: "2026-12-08T15:05:00.000Z" });

describe("attachment downloads", () => {
  const files = [
    { index: 1, filename: "invite.ics", contentType: "application/ics", size: 502, inline: false },
    { index: 2, filename: "agenda.pdf", contentType: "application/pdf", size: 20_480, inline: false },
    { index: 3, filename: "logo.png", contentType: "image/png", size: 300, inline: true },
  ];
  function withFiles(over: Parameters<typeof message>[0] = {}) {
    const client = seeded();
    client.setQueryData(keys.detail("hello", "c1"), detail({ messages: [message({ attachments: files, ...over })] }));
    return client;
  }

  it("gives each listed file a download named for it, asking for a new link by its own index on every click", async () => {
    let n = 0;
    const attachmentLink = vi.spyOn(api, "attachmentLink").mockImplementation(async () => link(++n));
    renderPane(withFiles());
    const pdf = await screen.findByRole("button", { name: "Download agenda.pdf, 20 KB" });
    expect(screen.getByRole("button", { name: "Download invite.ics, 502 B" })).toBeVisible();
    expect(screen.queryByRole("button", { name: /logo\.png/ })).toBeNull();

    await userEvent.click(pdf);
    await waitFor(() => expect(downloadHere).toHaveBeenCalledTimes(1));
    expect(attachmentLink).toHaveBeenLastCalledWith("hello", "c1", "m1", 2);
    expect(downloadHere).toHaveBeenLastCalledWith(link(1).url);

    await userEvent.click(pdf);
    await waitFor(() => expect(downloadHere).toHaveBeenCalledTimes(2));
    expect(attachmentLink).toHaveBeenCalledTimes(2);
    expect(downloadHere).toHaveBeenLastCalledWith(link(2).url);

    await userEvent.click(screen.getByRole("button", { name: "Download invite.ics, 502 B" }));
    await waitFor(() => expect(downloadHere).toHaveBeenCalledTimes(3));
    expect(attachmentLink).toHaveBeenLastCalledWith("hello", "c1", "m1", 1);
  });

  it("says it’s opening while the link is on its way and ignores repeat clicks, then shows a failure in place", async () => {
    vi.mocked(downloadHere).mockClear();
    const answer = deferred<{ url: string; expiresAt: string }>();
    const attachmentLink = vi.spyOn(api, "attachmentLink").mockReturnValue(answer.promise);
    renderPane(withFiles());
    const pdf = await screen.findByRole("button", { name: "Download agenda.pdf, 20 KB" });
    await userEvent.click(pdf);
    expect(pdf).toHaveAttribute("aria-disabled", "true");
    expect(pdf).toHaveTextContent("Opening");
    await userEvent.click(pdf);
    expect(attachmentLink).toHaveBeenCalledTimes(1);

    answer.reject(new ApiFailure(500, "internal", "The mail service had a problem. Try again."));
    expect(await screen.findByRole("alert")).toHaveTextContent("Couldn’t download agenda.pdf. The mail service had a problem. Try again.");
    expect(pdf).not.toHaveAttribute("aria-disabled");
    expect(pdf).toHaveTextContent("20 KB");
    expect(downloadHere).not.toHaveBeenCalled();
  });

  it("lists the files of a message flagged as spam without a download", async () => {
    const attachmentLink = vi.spyOn(api, "attachmentLink");
    renderPane(withFiles({ flags: ["spam"] }));
    expect(await screen.findByText("agenda.pdf")).toBeVisible();
    expect(screen.queryByRole("button", { name: /^Download / })).toBeNull();
    expect(attachmentLink).not.toHaveBeenCalled();
  });
});

