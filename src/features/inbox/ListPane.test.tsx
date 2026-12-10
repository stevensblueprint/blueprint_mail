// @vitest-environment happy-dom
import { act, fireEvent, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import type { ConversationSummary } from "@/api/types";
import { mailbox, summary } from "@/test/fixtures";
import { renderWithClient } from "@/test/render";
import { ListPane, type ListPaneProps } from "./ListPane";
import type { ListState } from "./listState";

const NOW = Date.parse("2026-12-08T15:00:00.000Z");

function ready(items: ConversationSummary[], over: Partial<Extract<ListState, { phase: "ready" }>> = {}): ListState {
  return { phase: "ready", items, hasMore: false, more: { phase: "idle" }, freshness: { kind: "live" }, placeholder: false, ...over };
}

function props(over: Partial<ListPaneProps> = {}): ListPaneProps {
  return {
    title: "Inbox",
    mailboxes: [mailbox],
    view: "needs_response",
    onView: vi.fn<ListPaneProps["onView"]>(),
    showTabs: true,
    q: "",
    onQuery: vi.fn<ListPaneProps["onQuery"]>(),
    grouped: false,
    onGrouped: vi.fn<ListPaneProps["onGrouped"]>(),
    list: ready([summary()]),
    onLoadMore: vi.fn<ListPaneProps["onLoadMore"]>(),
    onRetry: vi.fn<ListPaneProps["onRetry"]>(),
    onOpen: vi.fn<ListPaneProps["onOpen"]>(),
    hidden: false,
    now: NOW,
    ...over,
  };
}

afterEach(() => vi.useRealTimers());

describe("list row", () => {
  it("shows who wrote, the subject and whether it is unread, and opens on click", async () => {
    const onOpen = vi.fn<ListPaneProps["onOpen"]>();
    const c = summary({ unread: true, subject: "Spring sponsorship tiers", participants: [{ address: "jordan@example.com", name: "Jordan Example" }] });
    renderWithClient(<ListPane {...props({ list: ready([c, summary({ id: "c2", subject: "Second" })]), onOpen })} />);

    const row = screen.getByRole("button", { name: /Spring sponsorship tiers/ });
    expect(row).toHaveTextContent("Jordan Example");
    expect(row).toHaveAttribute("data-unread", "true");
    expect(screen.getByRole("button", { name: /Second/ })).toHaveAttribute("data-unread", "false");

    await userEvent.click(row);
    expect(onOpen).toHaveBeenCalledWith(c);
  });

  it("marks the open conversation's row as current", () => {
    renderWithClient(<ListPane {...props({ list: ready([summary(), summary({ id: "c2", subject: "Second" })]), selectedKey: "hello/c2" })} />);
    expect(screen.getByRole("button", { name: /Second/ })).toHaveAttribute("aria-current", "true");
    expect(screen.getByRole("button", { name: /Volunteer/ })).toHaveAttribute("aria-current", "false");
  });

  it("reports intent after the pointer rests on a row, not on a pass over it", () => {
    vi.useFakeTimers();
    const onIntent = vi.fn<(c: ConversationSummary) => void>();
    const c = summary();
    renderWithClient(<ListPane {...props({ onIntent })} />);
    const row = screen.getByRole("button", { name: /Volunteer/ });

    fireEvent.pointerEnter(row);
    fireEvent.pointerLeave(row);
    act(() => void vi.advanceTimersByTime(500));
    expect(onIntent).not.toHaveBeenCalled();

    fireEvent.pointerEnter(row);
    act(() => void vi.advanceTimersByTime(200));
    expect(onIntent).toHaveBeenCalledWith(c);

    onIntent.mockClear();
    fireEvent.focus(row);
    act(() => void vi.advanceTimersByTime(200));
    expect(onIntent).toHaveBeenCalledTimes(1);
  });

  it("keeps rows on screen and says so when the list could not refresh", async () => {
    const onRetry = vi.fn<() => void>();
    const at = Date.parse("2026-12-08T14:30:00.000Z");
    renderWithClient(<ListPane {...props({ onRetry, list: ready([summary()], { freshness: { kind: "failed", at, message: "x" } }) })} />);
    expect(screen.getByRole("button", { name: /Volunteer/ })).toBeInTheDocument();
    expect(screen.getByText(/Couldn’t refresh\. Showing conversations loaded at/)).toBeInTheDocument();
    await userEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(onRetry).toHaveBeenCalled();
  });

  it("says when it is offline instead of showing an error page", () => {
    renderWithClient(<ListPane {...props({ list: ready([summary()], { freshness: { kind: "offline", at: NOW } }) })} />);
    expect(screen.getByText(/You’re offline\. Showing conversations loaded at/)).toBeInTheDocument();
  });
});

describe("search box", () => {
  it("applies typing after a pause, keeps what is typed when the URL catches up, and follows outside changes", () => {
    vi.useFakeTimers();
    const onQuery = vi.fn<(q: string) => void>();
    const { rerender } = renderWithClient(<ListPane {...props({ onQuery })} />);
    fireEvent.click(screen.getByRole("button", { name: "Search" }));
    const box = screen.getByRole("searchbox", { name: "Search conversations" });

    fireEvent.change(box, { target: { value: "pantry " } });
    act(() => void vi.advanceTimersByTime(100));
    expect(onQuery).not.toHaveBeenCalled();
    act(() => void vi.advanceTimersByTime(200));
    expect(onQuery).toHaveBeenCalledWith("pantry");

    // The URL now says "pantry": the trailing space the member typed stays.
    rerender(<ListPane {...props({ onQuery, q: "pantry" })} />);
    expect(box).toHaveValue("pantry ");

    // Back button: the URL changes from outside, and the box follows.
    rerender(<ListPane {...props({ onQuery, q: "sponsor" })} />);
    expect(box).toHaveValue("sponsor");
    act(() => void vi.advanceTimersByTime(500));
    expect(onQuery).toHaveBeenCalledTimes(1);
  });
});

const tally = (needsResponse: number) => ({ total: 5, unread: 0, needsResponse, truncated: false });

describe("list copy", () => {
  it("names a conversation with no participants Unknown sender, never a placeholder address", () => {
    renderWithClient(<ListPane {...props({ list: ready([summary({ subject: "Orphan", participants: [] })]) })} />);
    const row = screen.getByRole("button", { name: /Orphan/ });
    expect(row).toHaveTextContent("Unknown sender");
    expect(row).not.toHaveTextContent("unknown@unknown");
  });

  it("counts a section of one in the singular for screen readers", () => {
    renderWithClient(<ListPane {...props({ view: "all", list: ready([summary({ lastActivityAt: "2026-12-08T14:00:00.000Z" })]) })} />);
    expect(screen.getByRole("heading", { name: /, 1 conversation$/ })).toBeInTheDocument();
  });

  it("puts the needs-response count on its tab, and none when there is nothing to answer", () => {
    const { rerender } = renderWithClient(<ListPane {...props({ view: "all", tally: tally(3) })} />);
    expect(screen.getByRole("tab", { name: "Needs response, 3" })).toBeInTheDocument();
    rerender(<ListPane {...props({ view: "all", tally: tally(0) })} />);
    expect(screen.getByRole("tab", { name: "Needs response" })).toBeInTheDocument();
  });

  it("shows N+ on the tabs, and says at least, when the counts stopped short", () => {
    renderWithClient(<ListPane {...props({ view: "all", tally: { total: 100, unread: 55, needsResponse: 100, truncated: true } })} />);
    const unread = screen.getByRole("tab", { name: "Unread, at least 55" });
    expect(unread).toHaveTextContent("55+");
    expect(screen.getByRole("tab", { name: "Needs response, at least 100" })).toHaveTextContent("100+");
  });

  it("groups into Open and Resolved, and the toggle says what it does without a pressed state", async () => {
    const onGrouped = vi.fn<ListPaneProps["onGrouped"]>();
    const items = [summary({ id: "a", status: "needs_response" }), summary({ id: "b", status: "resolved" })];
    renderWithClient(<ListPane {...props({ view: "all", grouped: true, onGrouped, list: ready(items) })} />);
    expect(screen.getByRole("heading", { name: /^Open/ })).toBeInTheDocument();
    expect(screen.getByRole("heading", { name: /^Resolved/ })).toBeInTheDocument();
    const toggle = screen.getByRole("button", { name: "Show one list" });
    expect(toggle).not.toHaveAttribute("aria-pressed");
    await userEvent.click(toggle);
    expect(onGrouped).toHaveBeenCalledWith(false);
  });
});
