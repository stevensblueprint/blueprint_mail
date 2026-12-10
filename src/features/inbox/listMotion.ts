import { Component, type RefObject } from "react";
import { motionMs, play } from "@/lib/motion";

/**
 * When conversations leave the list (resolved, read in Unread, changed by someone else), the row
 * fades where it was and the rows below slide up into its place, instead of jumping.
 *
 * A class component for `getSnapshotBeforeUpdate`: it reads the rows' positions in the same commit,
 * just before React changes the DOM, so the measurement is exact whatever the scroll position.
 * It animates only removals within one scope (same view, search and grouping); a change of scope,
 * new rows arriving, more rows loading or reduced motion all update the list at once.
 *
 * The leaving row is a copy, out of the accessibility tree (`aria-hidden`, `inert`), with no pointer
 * events, laid over the list for `--bp-fast` and then removed. The rows themselves are never held
 * back: the data and focus are already final when the animation starts.
 */
export interface ListMotionProps {
  /** The scrolling list; rows are `li[data-key]` inside it. */
  scroller: RefObject<HTMLElement | null>;
  /** Row keys in display order. */
  keys: readonly string[];
  /** View, search and grouping: a different scope never animates. */
  scope: string;
}

interface Row {
  el: HTMLElement;
  top: number;
  left: number;
  width: number;
  height: number;
}
type Snapshot = Map<string, Row> | null;

/** More than this many rows leaving at once is a refresh, not something to watch. */
const MAX_LEAVING = 6;

export class ListMotion extends Component<ListMotionProps> {
  private ghosts = new Set<HTMLElement>();

  override shouldComponentUpdate(next: ListMotionProps): boolean {
    return next.keys !== this.props.keys || next.scope !== this.props.scope;
  }

  override getSnapshotBeforeUpdate(prev: ListMotionProps): Snapshot {
    if (prev.scope !== this.props.scope) return null;
    const next = new Set(this.props.keys);
    const leaving = prev.keys.filter((k) => !next.has(k));
    const before = new Set(prev.keys);
    const arriving = this.props.keys.some((k) => !before.has(k));
    if (!leaving.length || leaving.length > MAX_LEAVING || arriving) return null;
    const scroller = this.props.scroller.current;
    if (!scroller || motionMs("base") === 0) return null;
    return measure(scroller);
  }

  override componentDidUpdate(_prev: ListMotionProps, _state: unknown, snapshot: Snapshot): void {
    const scroller = this.props.scroller.current;
    if (!snapshot || !scroller) return;
    const box = scroller.getBoundingClientRect();
    const fast = motionMs("fast");
    const base = motionMs("base");
    const now = new Map<string, HTMLElement>();
    for (const li of scroller.querySelectorAll<HTMLElement>("li[data-key]")) now.set(li.dataset.key ?? "", li);

    // Rows that stayed: from where they were to where they are.
    for (const [key, li] of now) {
      const was = snapshot.get(key);
      if (!was) continue;
      const r = li.getBoundingClientRect();
      const dy = was.top - r.top;
      if (Math.abs(dy) < 1 || !overlaps(was.top, was.height, box) && !overlaps(r.top, r.height, box)) continue;
      void play(li, [{ transform: `translateY(${dy}px)` }, { transform: "translateY(0)" }], base);
    }

    // Rows that left: a copy fades where the row was, under the rows sliding up.
    for (const [key, was] of snapshot) {
      if (now.has(key) || !overlaps(was.top, was.height, box)) continue;
      const ghost = was.el.cloneNode(true) as HTMLElement;
      ghost.removeAttribute("data-key");
      ghost.className = "list-ghost";
      ghost.setAttribute("aria-hidden", "true");
      ghost.inert = true;
      Object.assign(ghost.style, {
        top: `${was.top - box.top + scroller.scrollTop}px`,
        left: `${was.left - box.left + scroller.scrollLeft}px`,
        width: `${was.width}px`,
        height: `${was.height}px`,
      });
      scroller.append(ghost);
      this.ghosts.add(ghost);
      void play(ghost, [{ opacity: 1 }, { opacity: 0 }], fast, { fill: "forwards" }).then(() => {
        ghost.remove();
        this.ghosts.delete(ghost);
      });
    }
  }

  override componentWillUnmount(): void {
    for (const g of this.ghosts) g.remove();
    this.ghosts.clear();
  }

  override render() {
    return null;
  }
}

function measure(scroller: HTMLElement): Map<string, Row> {
  const rows = new Map<string, Row>();
  for (const li of scroller.querySelectorAll<HTMLElement>("li[data-key]")) {
    const r = li.getBoundingClientRect();
    rows.set(li.dataset.key ?? "", { el: li, top: r.top, left: r.left, width: r.width, height: r.height });
  }
  return rows;
}

function overlaps(top: number, height: number, box: DOMRect): boolean {
  return top + height > box.top && top < box.bottom;
}
