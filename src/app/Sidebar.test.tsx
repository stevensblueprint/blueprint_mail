// @vitest-environment happy-dom
import { screen, within } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import { mailbox, summary } from "@/test/fixtures";
import { renderWithClient } from "@/test/render";
import { tally, type Counts } from "./counts";
import { Sidebar, type SidebarProps } from "./Sidebar";

/** 55 conversations in hello@ that need a response, 40 of them unread. */
function counts(truncated: boolean): Counts {
  const conversations = Array.from({ length: 55 }, (_, i) =>
    summary({ id: `c${i}`, mailboxId: mailbox.id, status: "needs_response", unread: i < 40 }),
  );
  return tally(conversations, truncated);
}

function props(over: Partial<SidebarProps> = {}): SidebarProps {
  return {
    collapsed: false,
    canToggle: false,
    onToggleCollapsed: vi.fn<SidebarProps["onToggleCollapsed"]>(),
    mailboxes: [mailbox],
    scope: "all",
    onScope: vi.fn<SidebarProps["onScope"]>(),
    view: "all",
    onView: vi.fn<SidebarProps["onView"]>(),
    account: { name: "Alex Example", email: "alex@example.org" },
    sidebarStyle: "list",
    onSidebarStyle: vi.fn<SidebarProps["onSidebarStyle"]>(),
    ...over,
  };
}

describe("sidebar counts", () => {
  it("lists exact counts as they are when every conversation was counted", () => {
    renderWithClient(<Sidebar {...props({ counts: counts(false) })} />);
    const all = screen.getByRole("button", { name: /^All mailboxes/ });
    expect(all).toHaveAccessibleName(/^All mailboxes ?, 55 need a response$/);
    expect(within(all).getByText("55")).toBeInTheDocument();
  });

  it("says at least, and shows N+, in the mailbox list when the counts stopped short", () => {
    renderWithClient(<Sidebar {...props({ counts: counts(true) })} />);
    const all = screen.getByRole("button", { name: /^All mailboxes/ });
    expect(all).toHaveAccessibleName(/^All mailboxes ?, at least 55 need a response$/);
    expect(within(all).getByText("55+")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^hello/ })).toHaveAccessibleName(/^hello@example.org ?, at least 55 need a response$/);
  });

  it("says at least in the collapsed mailbox icons", () => {
    renderWithClient(<Sidebar {...props({ collapsed: true, counts: counts(true) })} />);
    expect(screen.getByRole("button", { name: "All mailboxes, at least 55 need a response" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "hello@example.org, at least 55 need a response" })).toBeInTheDocument();
  });

  it("says at least, and shows N+, beside the views in the switcher style", () => {
    renderWithClient(<Sidebar {...props({ sidebarStyle: "switcher", counts: counts(true) })} />);
    const unread = screen.getByRole("button", { name: /^Unread/ });
    expect(unread).toHaveAccessibleName(/^Unread ?, at least 40$/);
    expect(within(unread).getByText("40+")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /^Needs response/ })).toHaveAccessibleName(/^Needs response ?, at least 55$/);
  });

  it("keeps the switcher's exact counts as they are", () => {
    renderWithClient(<Sidebar {...props({ sidebarStyle: "switcher", counts: counts(false) })} />);
    const unread = screen.getByRole("button", { name: /^Unread/ });
    expect(within(unread).getByText("40")).toBeInTheDocument();
    expect(within(unread).queryByText(/\+/)).toBeNull();
  });

  it("says at least on the collapsed switcher's view icons", () => {
    renderWithClient(<Sidebar {...props({ sidebarStyle: "switcher", collapsed: true, counts: counts(true) })} />);
    expect(screen.getByRole("button", { name: "Unread, at least 40" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Needs response, at least 55" })).toBeInTheDocument();
  });
});

describe("tally", () => {
  it("marks every tally, including each mailbox's, as a lower bound when the counts stopped short", () => {
    const t = counts(true);
    expect(t.truncated).toBe(true);
    expect(t.all).toMatchObject({ needsResponse: 55, unread: 40, truncated: true });
    expect(t.byMailbox[mailbox.id]).toMatchObject({ truncated: true });
    expect(counts(false).all.truncated).toBe(false);
  });
});
