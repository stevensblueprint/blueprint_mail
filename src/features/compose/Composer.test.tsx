// @vitest-environment happy-dom
import { fireEvent, screen } from "@testing-library/react";
import { onlineManager } from "@tanstack/react-query";
import userEvent from "@testing-library/user-event";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ApiFailure, NetworkError, api } from "@/api/client";
import type { ReplyRequest } from "@/api/types";
import { attempt, detail, me, message, summary } from "@/test/fixtures";
import { renderWithClient } from "@/test/render";
import { loadDraft, newDraftKey, replyDraftKey, saveDraft } from "./drafts";
import { NewEmailComposer } from "./NewEmailComposer";
import { ReplyComposer } from "./ReplyComposer";

const conversation = detail({ messages: [message({ id: "m1" })] });
const draftKey = replyDraftKey(me.sub, "hello", "c1");

function seedDraft(html = "<p>Happy to help with the shifts.</p>") {
  saveDraft(draftKey, { v: 1, to: conversation.replyDefaults.to, cc: [], html, requestKey: "key-1", savedAt: "2026-12-08T15:00:00.000Z" });
}

function sentReply() {
  return { attempt: attempt({ requestKey: "key-1" }), conversation: summary({ version: 4, messageCount: 2, lastDirection: "outbound" }) };
}

function replyBody(call: number): ReplyRequest {
  const body = vi.mocked(api.reply).mock.calls[call]?.[2];
  if (!body) throw new Error(`no reply call ${call}`);
  return body;
}

beforeEach(() => {
  window.localStorage.clear();
  vi.spyOn(api, "signatures").mockResolvedValue([]);
  vi.spyOn(api, "templates").mockResolvedValue([]);
  vi.spyOn(api, "conversations").mockResolvedValue({ conversations: [] });
});
afterEach(() => {
  vi.restoreAllMocks();
  unstubPlatform();
  onlineManager.setOnline(true);
});

/** Pretends to be on another OS: navigator.userAgentData.platform and navigator.platform. */
function stubPlatform(uaPlatform: string, platform: string) {
  Object.defineProperty(window.navigator, "userAgentData", { value: { platform: uaPlatform }, configurable: true });
  Object.defineProperty(window.navigator, "platform", { value: platform, configurable: true });
}
function unstubPlatform() {
  Reflect.deleteProperty(window.navigator, "userAgentData");
  Reflect.deleteProperty(window.navigator, "platform");
}

describe("reply composer: send and retry", () => {
  it("sends with the key from the draft and the newest message it saw, then resolves", async () => {
    seedDraft();
    vi.spyOn(api, "reply").mockResolvedValue(sentReply());
    const setStatus = vi.spyOn(api, "setStatus").mockResolvedValue(summary({ status: "resolved", version: 5 }));
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);

    await userEvent.click(screen.getByRole("button", { name: "Send and resolve" }));

    expect(await screen.findByText("Sent and resolved")).toBeInTheDocument();
    const body = replyBody(0);
    expect(body.requestKey).toBe("key-1");
    expect(body.expectedLatestMessageId).toBe("m1");
    expect(body.to).toEqual(conversation.replyDefaults.to);
    expect(body.html).toContain("Happy to help with the shifts.");
    expect(setStatus).toHaveBeenCalledWith("hello", "c1", { status: "resolved", expectedVersion: 4 });
  });

  it("says a refused send was not sent, and Try again sends the same request again", async () => {
    seedDraft();
    const reply = vi
      .spyOn(api, "reply")
      .mockRejectedValueOnce(new ApiFailure(400, "invalid", "Add at least one recipient"))
      .mockResolvedValueOnce(sentReply());
    vi.spyOn(api, "setStatus").mockResolvedValue(summary({ status: "resolved", version: 5 }));
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);

    await userEvent.click(screen.getByRole("button", { name: "Send and resolve" }));
    expect(await screen.findByText("Not sent")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Add at least one recipient.");

    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Sent and resolved")).toBeInTheDocument();
    expect(reply).toHaveBeenCalledTimes(2);
    expect(replyBody(1)).toEqual(replyBody(0));
  });

  it("never reports a send it could not confirm as sent or refused", async () => {
    seedDraft();
    vi.spyOn(api, "reply").mockRejectedValue(new NetworkError());
    vi.spyOn(api, "sendAttempt").mockImplementation(() => new Promise(() => {}));
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);

    await userEvent.click(screen.getByRole("button", { name: "Send and resolve" }));
    expect(await screen.findByText("Not confirmed")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent("Couldn’t confirm this message went out. Trying again won’t send a second copy.");
    expect(screen.getByRole("button", { name: "Try again" })).toBeInTheDocument();
  });

  // Resolving never hides a message that arrived after the reply.
  it("Send and resolve leaves it in Needs response when a new message arrived after the reply", async () => {
    seedDraft();
    vi.spyOn(api, "reply").mockResolvedValue(sentReply());
    const newer = summary({ version: 6, status: "needs_response", lastDirection: "inbound", lastActivityAt: "2026-12-08T15:10:00.000Z", messageCount: 3 });
    const setStatus = vi.spyOn(api, "setStatus").mockRejectedValue(new ApiFailure(409, "conflict", "Version mismatch", newer));
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);

    await userEvent.click(screen.getByRole("button", { name: "Send and resolve" }));
    expect(await screen.findByText("Sent. A new message arrived, so it stays in Needs response.")).toBeInTheDocument();
    expect(setStatus).toHaveBeenCalledTimes(1);
    expect(setStatus).toHaveBeenCalledWith("hello", "c1", { status: "resolved", expectedVersion: 4 });
  });

  it("Send and resolve re-reads the conversation when a conflict doesn't say what changed", async () => {
    seedDraft();
    vi.spyOn(api, "reply").mockResolvedValue(sentReply());
    vi.spyOn(api, "conversation").mockResolvedValue(
      detail({ version: 6, status: "needs_response", lastDirection: "inbound", lastActivityAt: "2026-12-08T15:10:00.000Z", messageCount: 3 }),
    );
    const setStatus = vi.spyOn(api, "setStatus").mockRejectedValue(new ApiFailure(409, "conflict", "Version mismatch"));
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);

    await userEvent.click(screen.getByRole("button", { name: "Send and resolve" }));
    expect(await screen.findByText("Sent. A new message arrived, so it stays in Needs response.")).toBeInTheDocument();
    expect(setStatus).toHaveBeenCalledTimes(1);
  });

  it("Send and resolve tries once more when only the version moved on", async () => {
    seedDraft();
    vi.spyOn(api, "reply").mockResolvedValue(sentReply());
    const moved = summary({ version: 5, status: "waiting", lastDirection: "outbound", messageCount: 2 });
    const setStatus = vi
      .spyOn(api, "setStatus")
      .mockRejectedValueOnce(new ApiFailure(409, "conflict", "Version mismatch", moved))
      .mockResolvedValueOnce(summary({ status: "resolved", version: 6, lastDirection: "outbound" }));
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);

    await userEvent.click(screen.getByRole("button", { name: "Send and resolve" }));
    expect(await screen.findByText("Sent and resolved")).toBeInTheDocument();
    expect(setStatus).toHaveBeenCalledTimes(2);
    expect(setStatus).toHaveBeenNthCalledWith(2, "hello", "c1", { status: "resolved", expectedVersion: 5 });
  });

  it("offline: fails at once, keeps the draft and queues nothing", async () => {
    seedDraft();
    const reply = vi.spyOn(api, "reply").mockResolvedValue(sentReply());
    vi.spyOn(api, "setStatus").mockResolvedValue(summary({ status: "resolved", version: 5 }));
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);
    onlineManager.setOnline(false);

    await userEvent.click(screen.getByRole("button", { name: "Send and resolve" }));
    expect(await screen.findByText("Not sent")).toBeInTheDocument();
    expect(screen.getByRole("alert")).toHaveTextContent(
      "You’re offline, so nothing was sent. Your draft is still here. Send it once you’re back online.",
    );
    expect(screen.getByRole("textbox", { name: "Reply" })).toHaveTextContent("Happy to help with the shifts.");
    expect(reply).not.toHaveBeenCalled();

    // Back online, nothing goes out by itself; Try again sends it.
    onlineManager.setOnline(true);
    expect(reply).not.toHaveBeenCalled();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(await screen.findByText("Sent and resolved")).toBeInTheDocument();
    expect(reply).toHaveBeenCalledTimes(1);
  });
});

/** The API's answer when someone else wrote after the member opened the thread. */
function refuse() {
  const current = summary({ version: 4, messageCount: 2, lastDirection: "outbound" });
  return new ApiFailure(409, "conflict", "Bob Example replied after you opened this conversation. Nothing was sent.", current);
}

describe("reply composer: someone replied first (409)", () => {
  const theirs = message({
    id: "m2",
    direction: "outbound",
    from: { address: "hello@example.org" },
    sentBy: { sub: "bob", name: "Bob Example" },
    date: "2026-12-08T15:05:00.000Z",
    text: "I can take the Saturday shift.",
  });

  it("shows their message above the composer, keeps the draft, and Send anyway resends without the check", async () => {
    seedDraft();
    const reply = vi.spyOn(api, "reply").mockRejectedValueOnce(refuse()).mockResolvedValueOnce(sentReply());
    vi.spyOn(api, "conversation").mockResolvedValue(detail({ version: 4, messageCount: 2, messages: [message({ id: "m1" }), theirs] }));
    vi.spyOn(api, "setStatus").mockResolvedValue(summary({ status: "resolved", version: 5 }));
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);

    await userEvent.click(screen.getByRole("button", { name: "Send and resolve" }));

    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Bob Example replied while you were writing. Nothing was sent, and your draft is still here.");
    expect(await screen.findByRole("article", { name: "Message from Bob Example" })).toHaveTextContent("I can take the Saturday shift.");
    expect(screen.getByText("Not sent")).toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Reply" })).toHaveTextContent("Happy to help with the shifts.");

    await userEvent.click(screen.getByRole("button", { name: "Send anyway" }));
    expect(await screen.findByText("Sent and resolved")).toBeInTheDocument();
    expect(reply).toHaveBeenCalledTimes(2);
    expect(replyBody(0).expectedLatestMessageId).toBe("m1");
    expect(replyBody(1).expectedLatestMessageId).toBeUndefined();
    expect(replyBody(1).requestKey).toBe(replyBody(0).requestKey);
  });

  it("Read the new message closes the notice, keeps the draft and sends nothing", async () => {
    seedDraft();
    const reply = vi.spyOn(api, "reply").mockRejectedValueOnce(refuse());
    vi.spyOn(api, "conversation").mockResolvedValue(detail({ version: 4, messageCount: 2, messages: [message({ id: "m1" }), theirs] }));
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);

    await userEvent.click(screen.getByRole("button", { name: "Send and resolve" }));
    await userEvent.click(await screen.findByRole("button", { name: "Read the new message" }));

    expect(screen.queryByRole("button", { name: "Send anyway" })).not.toBeInTheDocument();
    expect(screen.getByRole("textbox", { name: "Reply" })).toHaveTextContent("Happy to help with the shifts.");
    expect(reply).toHaveBeenCalledTimes(1);
  });
});

describe("send shortcut labels", () => {
  it("on Windows: shows Ctrl Enter, and Ctrl+Enter runs Send and resolve", async () => {
    stubPlatform("Windows", "Win32");
    seedDraft();
    const reply = vi.spyOn(api, "reply").mockResolvedValue(sentReply());
    vi.spyOn(api, "setStatus").mockResolvedValue(summary({ status: "resolved", version: 5 }));
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);

    const hint = screen.getByText("to send and resolve").closest(".bp-kbd");
    expect(hint).toHaveTextContent("CtrlEnterto send and resolve");
    expect(screen.getByRole("button", { name: "Send and resolve" })).toHaveAttribute("aria-keyshortcuts", "Control+Enter");

    fireEvent.keyDown(screen.getByRole("textbox", { name: "Reply" }), { key: "Enter", ctrlKey: true });
    expect(await screen.findByText("Sent and resolved")).toBeInTheDocument();
    expect(reply).toHaveBeenCalledTimes(1);
  });

  it("on a Mac: shows the Command symbols", async () => {
    stubPlatform("macOS", "MacIntel");
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);
    // The reply box rests as one line; the hint shows once it opens.
    await userEvent.click(screen.getByRole("textbox", { name: "Reply" }));
    expect(screen.getByText("to send and resolve").closest(".bp-kbd")).toHaveTextContent("⌘↩to send and resolve");
    expect(screen.getByRole("button", { name: "Send and resolve" })).toHaveAttribute("aria-keyshortcuts", "Meta+Enter");
  });

  it("labels the formatting shortcuts for the platform", async () => {
    stubPlatform("Windows", "Win32");
    renderWithClient(<ReplyComposer conversation={conversation} me={me} />);
    await userEvent.click(screen.getByRole("button", { name: "Show formatting" }));
    expect(screen.getByRole("button", { name: "Bold" })).toHaveAttribute("aria-keyshortcuts", "Control+B");
    expect(screen.getByRole("button", { name: "Strikethrough" })).toHaveAttribute("aria-keyshortcuts", "Control+Shift+S");
    expect(screen.getByRole("button", { name: "Heading" })).toHaveAttribute("aria-keyshortcuts", "Control+Alt+2");
    expect(screen.getByRole("button", { name: "Link" })).toHaveAttribute("aria-keyshortcuts", "Control+K");
  });

  it("new email in the reading pane keeps a draft typed just before it closes", () => {
    const view = renderWithClient(<NewEmailComposer me={me} placement="pane" onClose={() => {}} />);
    expect(screen.getByRole("region", { name: "New email" })).toBeInTheDocument();
    fireEvent.change(screen.getByPlaceholderText("Subject"), { target: { value: "Orientation packet" } });
    // Closed (another conversation opened) before the autosave delay ran out.
    view.unmount();
    expect(loadDraft(newDraftKey(me.sub))?.subject).toBe("Orientation packet");
  });

  it("new email says plain send", () => {
    stubPlatform("Linux", "Linux x86_64");
    renderWithClient(<NewEmailComposer me={me} onClose={() => {}} />);
    expect(screen.getByText("to send").closest(".bp-kbd")).toHaveTextContent("CtrlEnterto send");
    expect(screen.getByRole("button", { name: "Send" })).toHaveAttribute("aria-keyshortcuts", "Control+Enter");
  });
});

describe("composer: the From name recipients see", () => {
  // A configured organisation that differs from both the default and the mailbox's display name.
  const club = { ...me, senderOrganization: "Hoboken Coders", mailboxes: me.mailboxes.map((m) => ({ ...m, displayName: "Stevens Blueprint Design" })) };

  it("reply From line uses the configured organisation", () => {
    seedDraft();
    renderWithClient(<ReplyComposer conversation={conversation} me={club} />);
    expect(screen.getByText("Alice Example (Hoboken Coders)", { exact: false })).toHaveTextContent("Alice Example (Hoboken Coders) <hello@example.org>");
  });

  it("new email Sent as uses the configured organisation", () => {
    renderWithClient(<NewEmailComposer me={club} onClose={() => {}} />);
    expect(screen.getByText("Sent as Alice Example (Hoboken Coders)")).toBeInTheDocument();
  });
});
