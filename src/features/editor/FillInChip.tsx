import { createContext, useCallback, useContext, useEffect, useId, useLayoutEffect, useMemo, useRef, useState, type FocusEvent, type KeyboardEvent } from "react";
import { createPortal } from "react-dom";
import * as Popover from "@radix-ui/react-popover";
import { Building2, CalendarDays, Link2, PenLine, UserRound, type LucideIcon } from "lucide-react";
import { PHONE_MAX, useMediaQuery } from "@/app/hooks";
import "./editor.css";

/** What a fill-in asks for, which picks its icon, question and suggestions. */
export type FillInKind = "name" | "organization" | "link" | "dayTime" | "date" | "month" | "academicYear" | "text";

export interface FillInSpec {
  kind: FillInKind;
  /** Short question above the suggestions, such as "Which organization?". */
  question: string;
  /** Up to four values to choose from; empty when only the member knows. */
  options: string[];
}

/** What the page around a fill-in knows: suggestions, link checks and the member's booking link. */
export interface FillInHost {
  describe(prompt: string): FillInSpec;
  /** A typed link made usable ("https://" added), or a problem to show under it. */
  checkLink(value: string): { link: string } | { problem: string };
  /** True when the member has a booking link saved, so a typed one isn't offered for saving. */
  hasBookingLink: boolean;
  /**
   * Saves a link the member chose to keep as their booking link. `leaving` is true when the chip was
   * filled in because focus left it: the click that moved focus may be discarding or closing the
   * draft, which must save nothing, so the host waits for that click (`afterClick`) and decides.
   */
  saveBookingLink(link: string, leaving?: boolean): void;
  /**
   * Where suggestions go on a phone while no on-screen keyboard is up: a row in the composer's
   * dock, just above its toolbar, so Send and the tools stay reachable. With the keyboard up they
   * rest on the keyboard instead; on a desktop they sit right above the chip.
   */
  strip?: HTMLElement | null;
}

const fallbackHost: FillInHost = {
  describe: (prompt) => ({ kind: "text", question: prompt, options: [] }),
  checkLink: (value) => ({ link: value.trim() }),
  hasBookingLink: true,
  saveBookingLink: () => undefined,
};

export const FillInHostContext = createContext<FillInHost>(fallbackHost);

const ICON: Record<FillInKind, LucideIcon> = {
  name: UserRound,
  organization: Building2,
  link: Link2,
  dayTime: CalendarDays,
  date: CalendarDays,
  month: CalendarDays,
  academicYear: CalendarDays,
  text: PenLine,
};

/** Marks a chip's input, so Tab can find the next one in the same composer. */
const CHIP_INPUT = "data-fill-in-input";
/** The composer (or other area) whose chips Tab moves between. */
export const FILL_IN_SCOPE = "data-fill-in-scope";
/**
 * On a scope: the desktop suggestions may use the whole window, not just the scope. A reply box is
 * short and sits at the bottom of the window, so room above a chip is in the conversation above it.
 */
export const FILL_IN_WINDOW = "data-fill-in-window";

function chipsIn(scope: ParentNode): HTMLInputElement[] {
  return Array.from(scope.querySelectorAll<HTMLInputElement>(`input[${CHIP_INPUT}]`));
}

function scopeOf(el: HTMLElement): ParentNode {
  return el.closest(`[${FILL_IN_SCOPE}]`) ?? el.ownerDocument;
}

/** Focuses the first unfilled chip in `scope`, which opens its suggestions. */
export function focusFirstFillIn(scope: ParentNode): boolean {
  const first = chipsIn(scope)[0];
  first?.focus();
  return Boolean(first);
}

/**
 * When a chip last lost focus. Suggestions that open right after (Tab, Enter or a pick moving to
 * the next chip) replace the last ones in place, without their entrance: only the first opening
 * animates, never a keyboard move between chips.
 */
let lastChipBlur = Number.NEGATIVE_INFINITY;
const MOVE_WINDOW_MS = 250;

/** True while a mouse button, pen or finger is down anywhere on the page. */
let pointerHeld = false;
let trackingPointer = false;
const pointerDown = () => {
  pointerHeld = true;
};
const pointerUp = () => {
  pointerHeld = false;
};
function trackPointer() {
  if (trackingPointer) return;
  trackingPointer = true;
  window.addEventListener("pointerdown", pointerDown, true);
  window.addEventListener("pointerup", pointerUp, true);
  window.addEventListener("pointercancel", pointerUp, true);
}

/**
 * Runs `fn` now, or, while a pointer is down, once it is released and its click has landed. A chip
 * that closes its suggestions on mousedown would move what is under the pointer (Send, say) before
 * the click arrives.
 */
function afterPointer(fn: () => void) {
  if (!pointerHeld) return fn();
  window.addEventListener("pointerup", () => window.setTimeout(fn, 0), { once: true });
}

/**
 * Runs `fn` once the click that is taking focus away has landed. A mouse moves focus on mousedown,
 * before its click; a tap moves it after the finger lifts, in the same task as its click. Either way
 * a timer started then runs after the click's handlers.
 */
export function afterClick(fn: () => void) {
  afterPointer(() => window.setTimeout(fn, 0));
}

/** The nearest ancestor of `el` that scrolls vertically. */
function scrollerOf(el: HTMLElement): HTMLElement | null {
  for (let p = el.parentElement; p; p = p.parentElement) {
    const { overflowY } = getComputedStyle(p);
    if (overflowY === "auto" || overflowY === "scroll") return p;
  }
  return null;
}

/** Room left between a chip and the phone strip above the keyboard, in px. */
const STRIP_GAP_PX = 8;

/**
 * While the phone strip rests on the keyboard, it covers the bottom of the text, and a short draft
 * has nothing below the chip to scroll up by. This keeps room the strip's size at the end of the
 * chip's scroll area (and as its scroll padding, so the caret following typing stays clear of it)
 * and moves the chip above the strip: the member keeps their eyes on the chip they're filling in.
 * It jumps rather than glides, since it follows the keyboard (nothing animates on keyboard moves).
 * The room goes when the strip does; desktops never get here.
 */
function useRoomAboveStrip(input: HTMLInputElement | null, strip: HTMLElement | null, keyboardTop: number) {
  useLayoutEffect(() => {
    const scroller = input && strip ? scrollerOf(input) : null;
    if (!input || !strip || !scroller) return;
    const base = Number.parseFloat(getComputedStyle(scroller).paddingBottom) || 0;
    const fit = () => {
      // The strip sits on the keyboard (its anchor), so its top is known before Radix places it.
      const stripTop = keyboardTop - strip.offsetHeight - STRIP_GAP_PX;
      const covered = Math.max(0, Math.ceil(scroller.getBoundingClientRect().bottom - stripTop));
      scroller.style.paddingBottom = covered ? `${base + covered}px` : "";
      scroller.style.scrollPaddingBottom = covered ? `${covered}px` : "";
      input.scrollIntoView({ block: "nearest", behavior: "instant" });
      // A scroll area that grows with its text (a reply box) passes what it can't lift to the
      // areas around it.
      let lift = Math.ceil(input.getBoundingClientRect().bottom - stripTop);
      for (let p: HTMLElement | null = scroller; p && lift > 0; p = scrollerOf(p)) {
        const before = p.scrollTop;
        p.scrollTop = before + lift;
        lift -= p.scrollTop - before;
      }
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(strip);
    return () => {
      observer.disconnect();
      scroller.style.paddingBottom = "";
      scroller.style.scrollPaddingBottom = "";
    };
  }, [input, strip, keyboardTop]);
}

/** Taller than this, the gap under the visual viewport is an on-screen keyboard, not browser chrome. */
const KEYBOARD_MIN_PX = 120;

function readKeyboard(): { top: number; open: boolean } {
  const vv = window.visualViewport;
  if (!vv) return { top: window.innerHeight, open: false };
  // Zoomed in, the visual viewport is smaller too; scale it back before comparing.
  return { top: vv.offsetTop + vv.height, open: window.innerHeight - vv.height * vv.scale > KEYBOARD_MIN_PX };
}

/**
 * Whether an on-screen keyboard is up, and the bottom of what's visible above it, for the phone
 * strip to sit on. The visual viewport shrinks when a keyboard opens; the layout viewport doesn't.
 */
function useKeyboard(enabled: boolean): { top: number; open: boolean } {
  const [state, setState] = useState(readKeyboard);
  useEffect(() => {
    const vv = window.visualViewport;
    if (!enabled || !vv) return;
    const update = () =>
      setState((cur) => {
        const next = readKeyboard();
        return cur.top === next.top && cur.open === next.open ? cur : next;
      });
    update();
    vv.addEventListener("resize", update);
    vv.addEventListener("scroll", update);
    return () => {
      vv.removeEventListener("resize", update);
      vv.removeEventListener("scroll", update);
    };
  }, [enabled]);
  return state;
}

/**
 * One unfilled fill-in, such as "their organization": a quiet dashed chip in the text. Focus it
 * (click or Tab) and it takes typing, with a few suggestions. On a desktop they sit in a small
 * popover right above the chip, where the member is looking (below it only when the composer, or
 * the window for a reply box, has no room above); it may cover the line above, never the chip.
 * Typed and left (a click on Send, say), it counts as filled in; a link that isn't usable stays,
 * and shows why when the chip is next focused. On a phone they sit in a strip
 * above the toolbar, or on the keyboard while it's up. Enter or a suggestion fills it in and moves
 * to the next one; Tab and Shift+Tab move between them; Esc closes the suggestions; Backspace in an
 * empty chip removes it.
 *
 * `onCommit` replaces the chip with the value. `onLast` runs when that was the last chip, to put the
 * caret after it.
 */
export function FillInChip({
  prompt,
  onCommit,
  onRemove,
  onLast,
}: {
  prompt: string;
  onCommit: (value: string, kind: FillInKind) => void;
  onRemove: () => void;
  onLast?: () => void;
}) {
  const host = useContext(FillInHostContext);
  const spec = host.describe(prompt);
  const phone = useMediaQuery(`(max-width: ${PHONE_MAX}px)`);
  const uid = useId();
  const ids = { list: `${uid}-list`, question: `${uid}-q`, hint: `${uid}-hint`, error: `${uid}-error`, save: `${uid}-save` };
  const chip = useRef<HTMLSpanElement>(null);
  const input = useRef<HTMLInputElement>(null);
  const saveBox = useRef<HTMLInputElement>(null);
  const done = useRef(false);
  const [value, setValue] = useState("");
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(-1);
  const [problem, setProblem] = useState<string>();
  const [saveLink, setSaveLink] = useState(false);
  const [instant, setInstant] = useState(false);
  /**
   * Where the desktop popover must fit: the composer around the chip (it flips below only when
   * there's no room above inside it), or the window for a reply box.
   */
  const [boundary, setBoundary] = useState<Element | null>(null);
  /** The chip is scrolled out of sight inside the composer, so its desktop suggestions hide too. */
  const [detached, setDetached] = useState(false);
  const keyboard = useKeyboard(phone && open);
  useEffect(trackPointer, []);
  /** Phone without an on-screen keyboard: the strip goes in the composer's dock, above Send and the tools. */
  const dock = phone && !keyboard.open ? (host.strip ?? null) : null;
  /** The phone strip resting on the keyboard (or on the bottom edge where there's no dock). */
  const [strip, setStrip] = useState<HTMLDivElement | null>(null);
  const [inputEl, setInputEl] = useState<HTMLInputElement | null>(null);
  const inputRef = useCallback((el: HTMLInputElement | null) => {
    input.current = el;
    setInputEl(el);
  }, []);
  useRoomAboveStrip(phone && open && !dock ? inputEl : null, phone && open && !dock ? strip : null, keyboard.top);
  // The dock row takes room from the text above it: keep the chip in view.
  useEffect(() => {
    if (!open || !dock) return;
    const frame = requestAnimationFrame(() => input.current?.scrollIntoView({ block: "nearest" }));
    return () => cancelAnimationFrame(frame);
  }, [open, dock]);

  // Radix hides the popover only when the chip leaves the boundary; with the window as the boundary,
  // a chip scrolled out of the composer's text would leave its suggestions floating. An observer on
  // the viewport sees every clipping scroll area between them.
  useEffect(() => {
    const el = chip.current;
    if (phone || !open || !el || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(([entry]) => setDetached(!entry?.isIntersecting));
    observer.observe(el);
    return () => {
      observer.disconnect();
      setDetached(false);
    };
  }, [phone, open]);

  const typed = value.trim();
  const options = useMemo(() => {
    const needle = typed.toLowerCase();
    return needle ? spec.options.filter((o) => o.toLowerCase().includes(needle)) : spec.options;
  }, [spec.options, typed]);
  const offerSave = spec.kind === "link" && !host.hasBookingLink && Boolean(typed);
  const Icon = ICON[spec.kind];

  /**
   * Fills the chip in. `dir` 1 or -1 then moves on (wrapping to the first chip left); 0 stays put.
   * `leaving`: focus is leaving the chip, not a choice made in it (see `saveBookingLink`).
   */
  const commit = (raw: string, dir: 1 | -1 | 0 = 1, leaving = false): boolean => {
    let text = raw.trim();
    if (!text || done.current) return false;
    if (spec.kind === "link") {
      const checked = host.checkLink(text);
      if ("problem" in checked) {
        setProblem(checked.problem);
        setOpen(true);
        return false;
      }
      text = checked.link;
      if (saveLink && !host.hasBookingLink) host.saveBookingLink(text, leaving);
    }
    const el = input.current;
    const scope = el ? scopeOf(el) : undefined;
    const all = scope ? chipsIn(scope) : [];
    const index = el ? all.indexOf(el) : -1;
    /** The chip to go to, among those left once this one is filled in. */
    const pick = (left: HTMLInputElement[]) => (dir > 0 ? (left[index] ?? left[0]) : (left[index - 1] ?? left.at(-1)));
    done.current = true;
    setOpen(false);
    // Focus moves before the chip leaves the page, so no keystroke lands in between.
    const next = dir === 0 ? undefined : pick(all.filter((c) => c !== el));
    next?.focus();
    onCommit(text, spec.kind);
    if (dir === 0 || !scope) return true;
    requestAnimationFrame(() => {
      if (next?.isConnected && document.activeElement === next) return;
      const again = next?.isConnected ? next : pick(chipsIn(scope));
      if (again) again.focus();
      else onLast?.();
    });
    return true;
  };

  /** Tab without filling in: the next or previous chip, if there is one. */
  const move = (dir: 1 | -1): boolean => {
    const el = input.current;
    if (!el) return false;
    const list = chipsIn(scopeOf(el));
    const next = list[list.indexOf(el) + dir];
    next?.focus();
    return Boolean(next);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      setOpen(true);
      if (!options.length) return;
      setActive((i) => (e.key === "ArrowDown" ? (i + 1) % options.length : i <= 0 ? options.length - 1 : i - 1));
    } else if (e.key === "Enter") {
      e.preventDefault();
      const choice = active >= 0 ? options[active] : undefined;
      if (choice !== undefined) commit(choice);
      else if (typed) commit(typed);
      else setOpen(true);
    } else if (e.key === "Tab") {
      const dir = e.shiftKey ? -1 : 1;
      if (dir > 0 && offerSave && open) {
        e.preventDefault();
        saveBox.current?.focus();
      } else if (typed) {
        e.preventDefault();
        commit(typed, dir);
      } else if (move(dir)) {
        e.preventDefault();
      }
    } else if (e.key === "Escape" && open) {
      // Esc closes the suggestions only, not the composer around them.
      e.preventDefault();
      e.stopPropagation();
      setOpen(false);
    } else if (e.key === "Backspace" && !value) {
      e.preventDefault();
      done.current = true;
      onRemove();
    }
  };

  const onBlur = (e: FocusEvent<HTMLInputElement>) => {
    lastChipBlur = performance.now();
    const to = e.relatedTarget as Node | null;
    if (to && (saveBox.current === to || document.getElementById(ids.list)?.closest(".fi-pop")?.contains(to))) return;
    // Typed and left: it counts as filled in, as in any form field (so a click on Send sends it).
    // A link that isn't usable stays, with its problem shown when the chip is next focused (Send
    // refuses and focuses it).
    if (typed) {
      const checked = spec.kind === "link" ? host.checkLink(typed) : undefined;
      if (!checked || "link" in checked) {
        commit(typed, 0, true);
        return;
      }
      setProblem(checked.problem);
    }
    afterPointer(() => {
      // Back in the chip by then (a click on it): nothing to close.
      if (document.activeElement !== input.current) setOpen(false);
    });
  };

  const listbox = (
    <div className="fi-options" role="listbox" id={ids.list} aria-labelledby={ids.question} aria-orientation="horizontal" hidden={!options.length}>
      {options.map((o, i) => (
        // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- Combobox pattern (aria-activedescendant): focus stays in the chip's input, whose onKeyDown moves through and picks options.
        <div
          key={o}
          id={`${uid}-o${i}`}
          role="option"
          tabIndex={-1}
          aria-selected={i === active}
          className="fi-option"
          onMouseDown={(e) => e.preventDefault()}
          onMouseEnter={() => setActive(i)}
          onClick={() => commit(o)}
        >
          {o}
        </div>
      ))}
    </div>
  );

  const hint =
    spec.kind === "link"
      ? spec.options.length
        ? "Or paste another link, then press Enter."
        : "Paste the link, then press Enter."
      : options.length
        ? undefined
        : "Type it, then press Enter.";

  const chipEl = (
    <span ref={chip} className="fi" data-kind={spec.kind} data-open={open ? "" : undefined}>
      <Icon className="fi-icon" aria-hidden="true" />
      <span className="fi-field">
        <span className="fi-sizer" aria-hidden="true">
          {value || prompt}
        </span>
        <input
          ref={inputRef}
          {...{ [CHIP_INPUT]: "" }}
          className="fi-input"
          role="combobox"
          aria-label={`Fill in: ${prompt}`}
          aria-expanded={open}
          aria-controls={ids.list}
          aria-autocomplete="list"
          aria-activedescendant={open && active >= 0 && options[active] ? `${uid}-o${active}` : undefined}
          aria-describedby={problem ? ids.error : hint ? ids.hint : undefined}
          aria-invalid={problem ? true : undefined}
          placeholder={prompt}
          value={value}
          size={1}
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={spec.kind !== "link"}
          enterKeyHint="next"
          onFocus={(e) => {
            setInstant(performance.now() - lastChipBlur < MOVE_WINDOW_MS);
            const scope = e.currentTarget.closest(`[${FILL_IN_SCOPE}]`);
            setBoundary(scope?.hasAttribute(FILL_IN_WINDOW) ? document.documentElement : scope);
            setOpen(true);
            setActive(options.length && !typed ? 0 : -1);
            if (phone) e.currentTarget.scrollIntoView({ block: "nearest" });
          }}
          onBlur={onBlur}
          onChange={(e) => {
            setValue(e.target.value);
            setProblem(undefined);
            setActive(-1);
            setOpen(true);
          }}
          onKeyDown={onKeyDown}
        />
      </span>
    </span>
  );

  const panel = (
    <>
    <p className="fi-question" id={ids.question}>
      {spec.question}
    </p>
    {listbox}
    {hint && !problem ? (
      <p className="fi-hint" id={ids.hint}>
        {hint}
      </p>
    ) : null}
    <p className="fi-error" id={ids.error} aria-live="polite" hidden={!problem}>
      {problem}
    </p>
    {offerSave ? (
      <label className="fi-save">
        <input
          ref={saveBox}
          id={ids.save}
          type="checkbox"
          checked={saveLink}
          onChange={(e) => setSaveLink(e.target.checked)}
          onKeyDown={(e) => {
            if (e.key === "Enter") {
              e.preventDefault();
              commit(typed);
            } else if (e.key === "Tab" && e.shiftKey) {
              e.preventDefault();
              input.current?.focus();
            } else if (e.key === "Tab") {
              e.preventDefault();
              if (!commit(typed)) input.current?.focus();
            }
          }}
        />
        Save as my booking link
      </label>
    ) : null}
    </>
  );

  // The chip keeps one place in the tree whichever way its suggestions show (popover, phone strip
  // or dock row). A keyboard opening or closing switches between those, and a remounted input would
  // lose focus and what was typed (and on a phone, focus leaving closes the keyboard again).
  return (
    <Popover.Root open={open && !dock} onOpenChange={setOpen}>
      {chipEl}
      <Popover.Anchor
        virtualRef={
          phone
            ? { current: { getBoundingClientRect: () => DOMRect.fromRect({ x: 0, y: keyboard.top, width: window.innerWidth, height: 0 }) } }
            : chip
        }
      />
      {dock && open
        ? createPortal(
            // A combobox popup with a question, not a dialog: focus stays in the chip, and a
            // tap on a suggestion or the checkbox leaves it there.
            // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- mousedown only keeps focus in the chip's input, which handles the keyboard
            <div className="fi-pop" data-layout="dock" data-instant={instant ? "" : undefined} role="group" aria-labelledby={ids.question} onMouseDown={(e) => e.preventDefault()}>
              {panel}
            </div>,
            dock,
          )
        : null}
      <Popover.Portal>
        <Popover.Content
          ref={phone ? setStrip : undefined}
          className="fi-pop"
          // A combobox popup with a question, not a dialog: focus never moves into it.
          role="group"
          aria-labelledby={ids.question}
          data-layout={phone ? "strip" : "float"}
          data-instant={instant ? "" : undefined}
          data-detached={detached ? "" : undefined}
          side="top"
          align="start"
          sideOffset={phone ? 0 : 6}
          collisionPadding={phone ? 8 : 4}
          // Above the chip unless the composer (a reply box: the window) has no room there; never
          // over the chip itself.
          collisionBoundary={phone ? [] : boundary}
          avoidCollisions={!phone}
          // Scrolled out of the composer's text, the chip takes its suggestions with it.
          hideWhenDetached={!phone}
          updatePositionStrategy={phone ? "always" : "optimized"}
          // Focus stays in the chip: the suggestions are a combobox popup, not a dialog.
          onOpenAutoFocus={(e) => e.preventDefault()}
          onCloseAutoFocus={(e) => e.preventDefault()}
          onFocusOutside={(e) => e.preventDefault()}
          // Radix dismisses an outside click once the click has landed. By then a refused Send may
          // have focused this chip again; a chip with focus keeps its suggestions (leaving it closes them).
          onInteractOutside={(e) => {
            if (chip.current?.contains(e.target as Node) || document.activeElement === input.current) e.preventDefault();
          }}
          // A click on a suggestion or the checkbox leaves focus in the chip.
          onMouseDown={(e) => e.preventDefault()}
        >
          {panel}
        </Popover.Content>
      </Popover.Portal>
    </Popover.Root>
  );
}
