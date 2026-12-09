import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import { ShieldAlert } from "lucide-react";
import type { ConversationSummary } from "@/api/types";
import { age, countText, displayName, plural, spokenCount, STATUS_LABEL } from "@/lib/format";
import { Avatar, Highlight, MailboxDot } from "./basics";
import { StatusGlyph } from "./status";

export interface TabItem<T extends string> {
  value: T;
  label: string;
  /**
   * A count worth acting on: "plain" (Unread) or "needs" (Needs response, orange). Hidden at zero.
   * `atLeast` marks a lower bound: shown "55+", read "at least 55".
   */
  badge?: { count: number; atLeast?: boolean; tone: "plain" | "needs" };
}

/**
 * Filter tabs. The selected tab is ink and semibold with a 2px ink underline that slides between
 * tabs; each label reserves its semibold width, so selecting never shifts the row. Arrow keys,
 * Home and End move focus; Enter, Space or a click selects. On a narrow pane the row scrolls
 * sideways, fades the edge that has more, and keeps the selected tab in view.
 */
export function ViewTabs<T extends string>({
  label,
  items,
  value,
  onChange,
  controls,
}: {
  label: string;
  items: TabItem<T>[];
  value: T;
  onChange: (value: T) => void;
  /** id of the region the tabs filter, for aria-controls. */
  controls?: string;
}) {
  const bar = useRef<HTMLDivElement>(null);
  const indicator = useRef<HTMLSpanElement>(null);
  const placed = useRef(false);
  const [edges, setEdges] = useState({ start: false, end: false });
  const selected = items.findIndex((t) => t.value === value);

  // Underline under the selected tab: placed without motion the first time, then it slides.
  const place = useCallback((animate: boolean) => {
    const el = bar.current;
    const line = indicator.current;
    const tab = el?.querySelectorAll<HTMLElement>('[role="tab"]')[selected];
    if (!el || !line || !tab) return;
    if (animate && placed.current) line.removeAttribute("data-still");
    else line.setAttribute("data-still", "");
    // The line spans the label and count, inside the tab's side padding.
    const inset = parseFloat(getComputedStyle(tab).paddingLeft) || 0;
    line.style.width = `${tab.offsetWidth - 2 * inset}px`;
    line.style.transform = `translateX(${tab.offsetLeft + inset}px)`;
    placed.current = true;
  }, [selected]);

  // Keep the selected tab in view, without smooth scrolling when motion is reduced.
  const reveal = useCallback((smooth: boolean) => {
    const el = bar.current;
    const tab = el?.querySelectorAll<HTMLElement>('[role="tab"]')[selected];
    if (!el || !tab || el.scrollWidth <= el.clientWidth) return;
    const pad = 24;
    const left = tab.offsetLeft - pad;
    const right = tab.offsetLeft + tab.offsetWidth + pad - el.clientWidth;
    const to = el.scrollLeft > left ? left : el.scrollLeft < right ? right : el.scrollLeft;
    const reduce = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    el.scrollTo?.({ left: Math.max(0, to), behavior: smooth && !reduce ? "smooth" : "auto" });
  }, [selected]);

  useLayoutEffect(() => {
    place(true);
    reveal(placed.current);
  }, [place, reveal]);

  useEffect(() => {
    const el = bar.current;
    if (!el) return;
    const update = () => {
      const start = el.scrollLeft > 1;
      const end = el.scrollLeft + el.clientWidth < el.scrollWidth - 1;
      setEdges((e) => (e.start === start && e.end === end ? e : { start, end }));
    };
    // A resize (fonts arriving, the pane shown again, a count growing a tab) re-measures without
    // animating, so the underline and the edge fade follow.
    const ro = typeof ResizeObserver === "undefined" ? undefined : new ResizeObserver(() => {
      place(false);
      update();
    });
    ro?.observe(el);
    for (const tab of el.querySelectorAll<HTMLElement>('[role="tab"]')) ro?.observe(tab);
    el.addEventListener("scroll", update, { passive: true });
    update();
    return () => {
      ro?.disconnect();
      el.removeEventListener("scroll", update);
    };
  }, [place]);

  const onKeyDown = (e: KeyboardEvent<HTMLButtonElement>) => {
    if (e.defaultPrevented || e.metaKey || e.ctrlKey || e.altKey) return;
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(e.key)) return;
    const tabs = [...(bar.current?.querySelectorAll<HTMLElement>('[role="tab"]') ?? [])];
    let i = tabs.indexOf(e.currentTarget);
    if (i === -1) return;
    const n = tabs.length;
    i = e.key === "Home" ? 0 : e.key === "End" ? n - 1 : (i + (e.key === "ArrowRight" ? 1 : -1) + n) % n;
    e.preventDefault();
    tabs[i]?.focus();
    tabs[i]?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  };

  return (
    <div
      ref={bar}
      className="bp-tabs"
      role="tablist"
      aria-label={label}
      data-more-start={edges.start || undefined}
      data-more-end={edges.end || undefined}
    >
      {items.map((t) => {
        const badge = t.badge && t.badge.count > 0 ? t.badge : undefined;
        return (
          <button
            key={t.value}
            type="button"
            role="tab"
            className="bp-tab"
            aria-selected={t.value === value}
            aria-controls={controls}
            aria-label={badge ? `${t.label}, ${spokenCount(badge.count, badge.atLeast)}` : undefined}
            tabIndex={t.value === value ? 0 : -1}
            onClick={() => onChange(t.value)}
            onKeyDown={onKeyDown}
          >
            <span className="bp-tab-label" data-label={t.label}>
              {t.label}
            </span>
            {badge ? (
              <span className="bp-badge" data-tone={badge.tone} aria-hidden="true">
                {countText(badge.count, badge.atLeast)}
              </span>
            ) : null}
          </button>
        );
      })}
      <span ref={indicator} className="bp-tab-indicator" aria-hidden="true" />
    </div>
  );
}

/**
 * One conversation in the list, in two lines: who wrote and when, then the subject and preview.
 * The unread dot sits in a fixed gutter left of the avatar, centred on it. The status glyph shows
 * only for Needs response (orange) and Resolved (green). `showMailbox` adds the mailbox dot before
 * the subject, for lists that mix mailboxes.
 */
export function ConversationRow({
  conversation: c,
  mailboxLabel,
  showMailbox,
  selected,
  query,
  now,
  onSelect,
  intentHandlers,
}: {
  conversation: ConversationSummary;
  mailboxLabel: string;
  showMailbox?: boolean;
  selected: boolean;
  query?: string;
  now?: number;
  onSelect: () => void;
  /** Hover and focus on the row, e.g. to fetch the thread before the click. */
  intentHandlers?: Pick<ComponentProps<"button">, "onPointerEnter" | "onPointerLeave" | "onFocus" | "onBlur">;
}) {
  // A conversation always has participants; if the API ever sends none, the row says so plainly
  // and the avatar shows "?".
  const first = c.participants[0];
  const lead = first ?? { address: "" };
  const leadName = first ? displayName(first) : UNKNOWN_SENDER;
  const others = c.participants.length > 1 ? ` +${c.participants.length - 1}` : "";
  const flagged = c.flags.length > 0;
  const needle = query?.trim().toLowerCase();
  // Opened here (unread to read): the dot fades out instead of vanishing. Only that change shows
  // it; a row that arrives already read never has one.
  const [wasUnread, setWasUnread] = useState(c.unread);
  const [fading, setFading] = useState(false);
  if (wasUnread !== c.unread) {
    setWasUnread(c.unread);
    setFading(wasUnread && !c.unread);
  }
  return (
    <button
      type="button"
      className="bp-row"
      aria-current={selected}
      data-unread={c.unread}
      onClick={onSelect}
      data-conversation={c.id}
      {...intentHandlers}
    >
      <span className="bp-row-lead">
        {c.unread ? (
          <span className="bp-unread-dot" role="img" aria-label="Unread" />
        ) : fading ? (
          <span className="bp-unread-fade" aria-hidden="true" onAnimationEnd={() => setFading(false)} />
        ) : null}
        <Avatar person={lead} />
      </span>
      <span className="bp-row-main">
        <span className="bp-row-line">
          <span className="bp-row-from" title={first ? `${leadName}${others} <${first.address}>` : leadName}>
            {/* bdi: a right-to-left name keeps " +2" after it. */}
            <bdi>
              <Highlight text={leadName} query={query} />
            </bdi>
            {others}
          </span>
          <time dateTime={c.lastActivityAt}>{age(c.lastActivityAt, now)}</time>
        </span>
        <span className="bp-row-line">
          {showMailbox ? <MailboxDot mailboxId={c.mailboxId} label={mailboxLabel} /> : null}
          <span className="bp-row-text">
            {flagged ? (
              <span className="bp-flag">
                <ShieldAlert aria-hidden="true" />
                {c.flags.includes("spam") ? "Likely spam" : "Sender not verified"}
              </span>
            ) : null}
            <span className="bp-row-subject">
              <Highlight text={c.subject || "(no subject)"} query={query} />
            </span>
            {"\u2002"}
            <span className="bp-row-snippet">
              <Highlight text={excerpt(c.snippet, needle)} query={query} />
            </span>
          </span>
          {c.status === "waiting" ? null : <StatusGlyph status={c.status} title={STATUS_LABEL[c.status]} />}
        </span>
      </span>
    </button>
  );
}

const UNKNOWN_SENDER = "Unknown sender";

/** Offset a long snippet so the matching text remains visible. */
function excerpt(snippet: string, needle?: string): string {
  if (!needle) return snippet;
  const at = snippet.toLowerCase().indexOf(needle);
  if (at < 32) return snippet;
  const from = snippet.lastIndexOf(" ", at - 16);
  return `…${snippet.slice(from === -1 ? at - 16 : from + 1)}`;
}

/** A list section's name ("Today"). Its count is for screen readers only. */
export function SectionHeader({ title, count, id }: { title: string; count: number; id?: string }) {
  return (
    <h3 className="bp-section" id={id}>
      {title}
      <span className="bp-visually-hidden">, {plural(count, "conversation", "conversations")}</span>
    </h3>
  );
}

/** Name what is missing and what to do in one sentence. */
export function EmptyState({
  title,
  children,
  action,
  align,
  art,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  align?: "start";
  /** A decorative picture above the heading (Byte, in the inbox). */
  art?: ReactNode;
}) {
  return (
    <div className="bp-empty" data-align={align} data-art={art ? "" : undefined}>
      {art}
      <h3>{title}</h3>
      <p>{children}</p>
      {action}
    </div>
  );
}

export function Properties({ rows }: { rows: { label: string; value: ReactNode }[] }) {
  return (
    <dl className="bp-props">
      {rows.map((r) => (
        <div key={r.label}>
          <dt>{r.label}</dt>
          <dd>{r.value}</dd>
        </div>
      ))}
    </dl>
  );
}

export function SettingsGroup({
  rows,
}: {
  rows: { title: ReactNode; description?: ReactNode; control?: ReactNode; key: string }[];
}) {
  return (
    <div className="bp-card">
      {rows.map((r) => (
        <div className="bp-card-row" key={r.key}>
          <div>
            <strong style={{ fontWeight: 500 }}>{r.title}</strong>
            {r.description ? <span>{r.description}</span> : null}
          </div>
          {r.control}
        </div>
      ))}
    </div>
  );
}
