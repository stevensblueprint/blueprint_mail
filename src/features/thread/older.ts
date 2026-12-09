import { Component, useCallback, useEffect, useMemo, useRef, useState, type RefObject } from "react";
import { isCancelledError, skipToken, useQuery, useQueryClient } from "@tanstack/react-query";
import { loadOlder, shownMessages, type OlderMessages } from "@/api/older";
import { keys } from "@/api/queries";
import type { ConversationDetail } from "@/api/types";
import { errorMessage } from "@/app/hooks";
import { plural } from "@/lib/format";

export interface OlderState {
  /** Oldest first: what the conversation shows, older pages included. */
  messages: ConversationDetail["messages"];
  /** The conversation began with older messages left out (so the control or its end state shows). */
  paged: boolean;
  /** Older messages remain to load. */
  more: boolean;
  loading: boolean;
  /** Why the last load failed, for the notice with Try again. */
  error?: string;
  /** For the live region after a load. */
  announce: string;
  load: () => void;
}

/**
 * The messages a conversation shows and the loader for older ones. A gap left by new messages
 * (see `shownMessages`) is filled at once, without waiting for a click.
 */
export function useOlderMessages(c: ConversationDetail): OlderState {
  const qc = useQueryClient();
  const { data: older } = useQuery<OlderMessages>({ queryKey: keys.older(c.mailboxId, c.id), queryFn: skipToken, staleTime: Infinity });
  const shown = useMemo(() => shownMessages(c, older), [c, older]);
  const [status, setStatus] = useState<{ loading: boolean; error?: string; announce: string }>({ loading: false, announce: "" });
  const busy = useRef(false);
  const latest = useRef(c);
  useEffect(() => {
    latest.current = c;
  }, [c]);

  const load = useCallback(() => {
    if (busy.current) return;
    busy.current = true;
    setStatus({ loading: true, announce: "" });
    loadOlder(qc, latest.current)
      .then((added) => {
        const still = shownMessages(latest.current, qc.getQueryData<OlderMessages>(keys.older(latest.current.mailboxId, latest.current.id)));
        const count = `Loaded ${plural(added, "older message", "older messages")}.`;
        setStatus({ loading: false, announce: still.more ? count : `${count} This is the start of the conversation.` });
      })
      .catch((err: unknown) => {
        // A cancelled load (the conversation closed, or the cache was cleared) isn't a failure.
        setStatus(isCancelledError(err) ? { loading: false, announce: "" } : { loading: false, error: errorMessage(err), announce: "" });
      })
      .finally(() => {
        busy.current = false;
      });
  }, [qc]);

  useEffect(() => {
    if (shown.gap && !status.loading && !status.error) load();
  }, [shown.gap, status.loading, status.error, load]);

  return {
    messages: shown.messages,
    // The conversation keeps its cursor after every older page has loaded, so this stays true.
    paged: Boolean(c.olderMessagesCursor),
    more: shown.more || shown.gap,
    loading: status.loading,
    error: status.error,
    announce: status.announce,
    load,
  };
}

export interface ScrollAnchorProps {
  /** The scrolling container; items are `li[data-key]` inside it. */
  scroller: RefObject<HTMLElement | null>;
  /** Item keys in display order. */
  keys: readonly string[];
}

type Anchor = { key: string; top: number } | null;

/**
 * Keeps the item the reader is looking at where it is when items arrive above it (older messages
 * loading), so the page doesn't jump. Items arriving below it, like a new message, move nothing.
 *
 * A class component for `getSnapshotBeforeUpdate`: it measures in the same commit, just before React
 * changes the DOM, which a layout effect can't do. Nothing animates: the position is simply kept.
 */
export class ScrollAnchor extends Component<ScrollAnchorProps> {
  override shouldComponentUpdate(next: ScrollAnchorProps): boolean {
    return next.keys !== this.props.keys;
  }

  override getSnapshotBeforeUpdate(prev: ScrollAnchorProps): Anchor {
    const before = new Set(prev.keys);
    if (!this.props.keys.some((k) => !before.has(k))) return null;
    const scroller = this.props.scroller.current;
    if (!scroller) return null;
    const top = scroller.getBoundingClientRect().top;
    // The first item still on screen: the one the reader is looking at.
    for (const li of scroller.querySelectorAll<HTMLElement>("li[data-key]")) {
      const r = li.getBoundingClientRect();
      if (r.bottom > top + 1) return { key: li.dataset.key ?? "", top: r.top - top };
    }
    return null;
  }

  override componentDidUpdate(_prev: ScrollAnchorProps, _state: unknown, anchor: Anchor): void {
    const scroller = this.props.scroller.current;
    if (!anchor || !scroller) return;
    const li = [...scroller.querySelectorAll<HTMLElement>("li[data-key]")].find((el) => el.dataset.key === anchor.key);
    if (!li) return;
    const moved = li.getBoundingClientRect().top - scroller.getBoundingClientRect().top - anchor.top;
    if (Math.abs(moved) >= 1) scroller.scrollTop += moved;
  }

  override render(): null {
    return null;
  }
}
