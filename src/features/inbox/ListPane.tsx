import { memo, useCallback, useEffect, useEffectEvent, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { ListFilter, Search, X } from "lucide-react";
import { DAY_LABEL, groupByDay } from "@/lib/format";
import type { ConversationSummary, ConversationView, MailboxSummary } from "@/api/types";
import {
  Button,
  ByteArt,
  ConnectionState,
  ConversationRow,
  EmptyState,
  IconButton,
  SearchField,
  SectionHeader,
  ViewTabs,
} from "@/design";
import type { Tally } from "@/app/counts";
import { clock, type Freshness, type ListState } from "./listState";
import { ListMotion } from "./listMotion";
import { INBOX_VIEWS, VIEWS, viewCount } from "./views";

const LIST_ID = "conversation-list";

const EMPTY: Record<ConversationView, { title: string; body: string }> = {
  all: { title: "No conversations yet", body: "New email shows up here when it arrives." },
  unread: { title: "Nothing unread", body: "Someone on the E-Board has opened every conversation here." },
  needs_response: { title: "All caught up", body: "Nothing needs a response right now." },
  sent: { title: "Nothing sent yet", body: "Replies and new emails sent from Blueprint Mail show up here." },
  resolved: { title: "Nothing resolved yet", body: "Set a conversation to Resolved when no one needs to act on it." },
  trash: { title: "Trash is empty", body: "Conversations moved to Trash stay here for 30 days, then they’re deleted for good." },
};

export const rowKey = (c: Pick<ConversationSummary, "mailboxId" | "id">) => `${c.mailboxId}/${c.id}`;

function isTyping(target: EventTarget | null): boolean {
  if (!(target instanceof HTMLElement)) return false;
  return target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName);
}

export interface ListPaneProps {
  title: string;
  /** Set when the scope is one mailbox that is not connected: shows its state instead of a list. */
  inactiveMailbox?: MailboxSummary;
  mailboxes: MailboxSummary[];
  view: ConversationView;
  onView: (view: ConversationView) => void;
  showTabs: boolean;
  /** The applied search (from the URL). */
  q: string;
  onQuery: (q: string) => void;
  grouped: boolean;
  onGrouped: (grouped: boolean) => void;
  tally?: Tally;
  list: ListState;
  onLoadMore: () => void;
  onRetry: () => void;
  /** Pointer rested on, or focus reached, a row: warm what opening it needs. */
  onIntent?: (c: ConversationSummary) => void;
  /** Row of the open conversation, or the last one opened on a phone. */
  selectedKey?: string;
  onOpen: (c: ConversationSummary) => void;
  /** Phone: the list is kept mounted but hidden while a thread is open. */
  hidden: boolean;
  /** Phone: the mailbox switcher stands in for the title text. */
  titleNode?: ReactNode;
  /** Extra buttons beside the title (phone: New email). */
  actions?: ReactNode;
  /** Phone: the Blueprint mark before the title. */
  brand?: ReactNode;
  /** The list mixes mailboxes (All mailboxes): rows mark each conversation with its mailbox dot. */
  mixed?: boolean;
  /** The Open and Resolved grouping toggle in the header (off on a phone, where space is short). */
  groupToggle?: boolean;
  /** Trash as the last tab (a phone, which has no sidebar). It shows anyway while Trash is open. */
  trashTab?: boolean;
  /** Say here when the rows may be out of date. Off where the sidebar says it instead. */
  showFreshness?: boolean;
  /** Phone: something placed above the rows, such as the first sign-in card. */
  banner?: ReactNode;
  now: number;
}

export function ListPane(props: ListPaneProps) {
  const { title, view, onView, showTabs, q, onQuery, grouped, onGrouped, tally, list, selectedKey, onOpen, onIntent, hidden, now } = props;
  const { groupToggle = true, showFreshness = true } = props;
  const searchRef = useRef<HTMLInputElement>(null);
  const searchButton = useRef<HTMLButtonElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const savedScroll = useRef(0);

  // Search: type freely, apply after 250 ms, follow the URL when it changes from outside (back/forward).
  const [text, setText] = useState(q);
  // The search this pane last sent to the URL, and the URL's search when it last rendered.
  const [sent, setSent] = useState(q);
  const [seen, setSeen] = useState(q);
  if (q !== seen) {
    setSeen(q);
    // Changed from outside (back/forward): show it. Our own update leaves the typed text alone.
    if (q !== sent) {
      setSent(q);
      setText(q);
    }
  }
  const send = (next: string) => {
    setSent(next);
    onQuery(next);
  };
  // Search sits behind the magnifier; it stays open while it holds a query.
  const [searchWanted, setSearchWanted] = useState(false);
  const searchOpen = searchWanted || text !== "" || q !== "";
  const focusSearch = useRef(false);
  const openSearch = () => {
    focusSearch.current = true;
    setSearchWanted(true);
    searchRef.current?.focus();
  };
  useLayoutEffect(() => {
    if (searchOpen && focusSearch.current) {
      focusSearch.current = false;
      searchRef.current?.focus();
    }
  }, [searchOpen]);
  // Typing applies 250 ms after the last key.
  const typing = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(typing.current), []);
  const onType = (value: string) => {
    setText(value);
    window.clearTimeout(typing.current);
    typing.current = window.setTimeout(() => {
      const next = value.trim();
      if (next !== q) send(next);
    }, 250);
  };

  // Phone back: put the list where it was and focus the row that was open. Runs only when the
  // list becomes visible again, not on every selection change.
  const restoreList = useEffectEvent((el: HTMLElement) => {
    el.scrollTop = savedScroll.current;
    if (!selectedKey) return;
    const row = el.querySelector<HTMLElement>(`[data-key="${CSS.escape(selectedKey)}"] .bp-row`);
    if (row && document.activeElement === document.body) row.focus({ preventScroll: true });
  });
  useLayoutEffect(() => {
    const el = scrollRef.current;
    if (!hidden && el) restoreList(el);
  }, [hidden]);

  const openSearchRef = useRef(openSearch);
  useLayoutEffect(() => {
    openSearchRef.current = openSearch;
  });

  // Keyboard: j/k or arrows move between rows, Enter opens (native button), "/" focuses search.
  useEffect(() => {
    if (hidden) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
      const target = e.target instanceof HTMLElement ? e.target : null;
      if (isTyping(target) || target?.closest('[role="menu"], [role="dialog"], [role="tablist"]')) return;
      if (e.key === "/") {
        e.preventDefault();
        openSearchRef.current();
        return;
      }
      const down = e.key === "j" || e.key === "ArrowDown";
      const up = e.key === "k" || e.key === "ArrowUp";
      if (!down && !up) return;
      const inList = Boolean(target && scrollRef.current?.contains(target));
      // Arrows keep scrolling the thread unless focus is already in the list.
      if ((e.key === "ArrowDown" || e.key === "ArrowUp") && !inList && target !== document.body) return;
      // Rows in the lists only: not the copy of a row that is fading out (listMotion.ts).
      const rows = [...(scrollRef.current?.querySelectorAll<HTMLElement>(".list-rows .bp-row") ?? [])];
      if (!rows.length) return;
      e.preventDefault();
      let at = inList ? rows.findIndex((r) => r === target) : -1;
      if (at === -1) at = rows.findIndex((r) => r.getAttribute("aria-current") === "true");
      const next = at === -1 ? (down ? 0 : rows.length - 1) : Math.min(rows.length - 1, Math.max(0, at + (down ? 1 : -1)));
      rows[next]?.focus();
      rows[next]?.scrollIntoView({ block: "nearest" });
    };
    document.addEventListener("keydown", onKey);
    return () => document.removeEventListener("keydown", onKey);
  }, [hidden]);

  // Rows are memoised; these keep their props stable while the latest handlers stay in refs.
  const latest = useRef({ onOpen, onIntent });
  useLayoutEffect(() => {
    latest.current = { onOpen, onIntent };
  });
  const openRow = useCallback((c: ConversationSummary) => {
    savedScroll.current = scrollRef.current?.scrollTop ?? 0;
    latest.current.onOpen(c);
  }, []);
  const intent = useIntent(useCallback((c: ConversationSummary) => latest.current.onIntent?.(c), []));

  // What the list shows, for animating rows that leave it (listMotion.ts).
  const items = list.phase === "ready" ? list.items : undefined;
  const keys = useMemo(() => items?.map(rowKey) ?? [], [items]);
  const motionScope = `${title}|${view}|${q}|${grouped ? "grouped" : "days"}|${list.phase}`;

  const withTrash = Boolean(props.trashTab) || view === "trash";
  const tabs = useMemo(
    () =>
      (withTrash ? VIEWS : INBOX_VIEWS).map((v) => {
        const count = viewCount(v.value, tally) ?? 0;
        const atLeast = tally?.truncated;
        const tone = v.value === "needs_response" ? ("needs" as const) : ("plain" as const);
        return {
          value: v.value,
          label: v.label,
          badge: v.value === "unread" || v.value === "needs_response" ? { count, atLeast, tone } : undefined,
        };
      }),
    [tally, withTrash],
  );
  const closeSearch = () => {
    window.clearTimeout(typing.current);
    setText("");
    if (q) send("");
    setSearchWanted(false);
    searchButton.current?.focus();
  };

  const head = (
    <div className="list-head">
      <div className="list-title">
        {props.brand ? <span className="list-brand">{props.brand}</span> : null}
        <h2>{props.titleNode ?? title}</h2>
        <span className="list-title-actions">
          {props.inactiveMailbox ? null : (
            <IconButton ref={searchButton} label="Search" aria-expanded={searchOpen} aria-keyshortcuts="/" onClick={openSearch}>
              <Search />
            </IconButton>
          )}
          {props.inactiveMailbox || !groupToggle ? null : (
            <IconButton label={grouped ? "Show one list" : "Group into Open and Resolved"} onClick={() => onGrouped(!grouped)}>
              <ListFilter />
            </IconButton>
          )}
          {props.actions}
        </span>
      </div>
      {props.inactiveMailbox ? null : (
        <>
          {searchOpen ? (
            <div className="list-search">
              <SearchField
                ref={searchRef}
                aria-label="Search conversations"
                placeholder="Search"
                value={text}
                onChange={(e) => onType(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key !== "Escape") return;
                  e.preventDefault();
                  if (text) {
                    window.clearTimeout(typing.current);
                    setText("");
                    send("");
                  } else {
                    closeSearch();
                  }
                }}
              />
              <IconButton label="Close search" onClick={closeSearch}>
                <X />
              </IconButton>
            </div>
          ) : null}
          {showTabs ? (
            <div className="list-tabs">
              <ViewTabs label="Views" items={tabs} value={view} onChange={onView} controls={LIST_ID} />
            </div>
          ) : null}
        </>
      )}
    </div>
  );

  if (props.inactiveMailbox) {
    const m = props.inactiveMailbox;
    return (
      <section className="list-pane" aria-label={title} hidden={hidden}>
        {head}
        <div className="list-scroll">
          <div className="list-inactive">
            <ConnectionState status={m.status} />
            <EmptyState title={`${m.address} isn’t connected yet`} align="start">
              {m.statusDetail ? `${m.statusDetail} ` : ""}Its email shows up here once it’s connected.
            </EmptyState>
          </div>
        </div>
      </section>
    );
  }

  let body: ReactNode;
  if (list.phase === "loading") {
    body = <ListSkeleton />;
  } else if (list.phase === "error") {
    body = (
      <div role="alert">
        <EmptyState
          title={list.offline ? "You’re offline" : "Couldn’t load conversations"}
          action={<Button onClick={props.onRetry}>Try again</Button>}
        >
          {list.message}
        </EmptyState>
      </div>
    );
  } else if (list.items.length === 0) {
    body = q ? (
      <EmptyState
        title={`No results for “${q}”`}
        art={<ByteArt size={80} />}
        action={
          <Button
            onClick={() => {
              window.clearTimeout(typing.current);
              setText("");
              send("");
            }}
          >
            Clear search
          </Button>
        }
      >
        Search checks names, addresses, subjects and the latest message preview. Try fewer words.
      </EmptyState>
    ) : props.mailboxes.length === 0 ? (
      <EmptyState title="No mailboxes yet" art={<ByteArt size={80} />}>
        Once an E-Board admin connects a mailbox, its email shows up here.
      </EmptyState>
    ) : (
      <EmptyState title={EMPTY[view].title} art={<ByteArt size={88} />}>
        {EMPTY[view].body}
      </EmptyState>
    );
  } else {
    const row = (c: ConversationSummary) => {
      const k = rowKey(c);
      return (
        <ListRow
          key={k}
          rowKey={k}
          conversation={c}
          mailboxLabel={props.mailboxes.find((m) => m.id === c.mailboxId)?.address ?? c.mailboxId}
          showMailbox={Boolean(props.mixed)}
          selected={k === selectedKey}
          query={q}
          now={now}
          onOpen={openRow}
          onIntent={intent}
        />
      );
    };
    const open = list.items.filter((c) => c.status !== "resolved");
    const resolved = list.items.filter((c) => c.status === "resolved");
    body = (
      <>
        {grouped ? (
          <>
            {open.length ? (
              <section aria-labelledby="group-open">
                <SectionHeader id="group-open" title="Open" count={open.length} />
                <ul className="list-rows">{open.map(row)}</ul>
              </section>
            ) : null}
            {resolved.length ? (
              <section aria-labelledby="group-resolved">
                <SectionHeader id="group-resolved" title="Resolved" count={resolved.length} />
                <ul className="list-rows">{resolved.map(row)}</ul>
              </section>
            ) : null}
          </>
        ) : (
          // Group by local calendar day so midnight matches the reader's time zone.
          groupByDay(list.items, (c) => c.lastActivityAt, now).map((g) => (
            <section key={g.bucket} aria-labelledby={`group-${g.bucket}`}>
              <SectionHeader id={`group-${g.bucket}`} title={DAY_LABEL[g.bucket]} count={g.items.length} />
              <ul className="list-rows">{g.items.map(row)}</ul>
            </section>
          ))
        )}
        {list.hasMore ? (
          <div className="list-more">
            {list.more.phase === "error" ? (
              <p className="bp-notice" data-tone="danger" role="alert">
                Couldn’t load more conversations. {list.more.message}
                <Button size="sm" onClick={props.onLoadMore}>
                  Try again
                </Button>
              </p>
            ) : (
              <Button variant="ghost" onClick={props.onLoadMore} disabled={list.more.phase === "loading"}>
                {list.more.phase === "loading" ? "Loading" : "Load more"}
              </Button>
            )}
          </div>
        ) : null}
      </>
    );
  }

  return (
    <section className="list-pane" aria-label={title} hidden={hidden}>
      {head}
      <div
        id={LIST_ID}
        className="list-scroll"
        ref={scrollRef}
        aria-busy={list.phase === "loading" || (list.phase === "ready" && list.placeholder)}
        onScroll={(e) => {
          savedScroll.current = e.currentTarget.scrollTop;
        }}
      >
        {showFreshness && list.phase === "ready" && list.freshness.kind !== "live" ? (
          <FreshnessNote freshness={list.freshness} onRetry={props.onRetry} />
        ) : null}
        {props.banner ? <div className="list-banner">{props.banner}</div> : null}
        {body}
      </div>
      <ListMotion scroller={scrollRef} keys={keys} scope={motionScope} />
    </section>
  );
}

/** Hovering or focusing a row for this long counts as intent to open it. */
const INTENT_MS = 120;

interface Intent {
  start: (c: ConversationSummary) => void;
  cancel: () => void;
}

/** Fires `act` once a row has held the pointer or focus for INTENT_MS; leaving earlier cancels it. */
function useIntent(act: (c: ConversationSummary) => void): Intent {
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);
  return useMemo(
    () => ({
      start: (c) => {
        window.clearTimeout(timer.current);
        timer.current = window.setTimeout(() => act(c), INTENT_MS);
      },
      cancel: () => window.clearTimeout(timer.current),
    }),
    [act],
  );
}

/** One list item. Memoised: a poll that changes one conversation re-renders one row. */
const ListRow = memo(function ListRow({
  rowKey: k,
  conversation: c,
  mailboxLabel,
  showMailbox,
  selected,
  query,
  now,
  onOpen,
  onIntent,
}: {
  rowKey: string;
  conversation: ConversationSummary;
  mailboxLabel: string;
  showMailbox: boolean;
  selected: boolean;
  query: string;
  now: number;
  onOpen: (c: ConversationSummary) => void;
  onIntent: Intent;
}) {
  return (
    <li data-key={k}>
      <ConversationRow
        intentHandlers={{
          onPointerEnter: () => onIntent.start(c),
          onPointerLeave: onIntent.cancel,
          onFocus: () => onIntent.start(c),
          onBlur: onIntent.cancel,
        }}
        conversation={c}
        mailboxLabel={mailboxLabel}
        showMailbox={showMailbox}
        selected={selected}
        query={query}
        now={now}
        onSelect={() => onOpen(c)}
      />
    </li>
  );
});

/** Says when the rows on screen were loaded if they may be out of date. */
function FreshnessNote({ freshness, onRetry }: { freshness: Exclude<Freshness, { kind: "live" }>; onRetry: () => void }) {
  return (
    <p className="bp-notice list-freshness" role="status">
      {freshness.kind === "offline"
        ? `You’re offline. Showing conversations loaded at ${clock(freshness.at)}.`
        : `Couldn’t refresh. Showing conversations loaded at ${clock(freshness.at)}.`}
      {freshness.kind === "failed" ? (
        <Button size="sm" onClick={onRetry}>
          Try again
        </Button>
      ) : null}
    </p>
  );
}

/** Placeholder rows with the same box as a real row: avatar, then the two lines. */
function ListSkeleton() {
  return (
    <ul className="list-rows" aria-label="Loading conversations">
      {Array.from({ length: 8 }, (_, i) => (
        <li key={i} className="bp-row skeleton-row" aria-hidden="true">
          <span className="bp-row-lead">
            <span className="skeleton skeleton-avatar" />
          </span>
          <span className="skeleton-lines">
            <span className="skeleton" style={{ width: `${36 + ((i * 17) % 24)}%` }} />
            <span className="skeleton" style={{ width: `${66 + ((i * 11) % 26)}%` }} />
          </span>
        </li>
      ))}
    </ul>
  );
}
