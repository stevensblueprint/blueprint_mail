import { useEffect, useId, useMemo, useRef, useState, type ComponentProps, type KeyboardEvent, type ReactNode } from "react";
import * as Popover from "@radix-ui/react-popover";
import { Button, SearchField } from "./basics";

export const PopoverRoot = Popover.Root;
export const PopoverTrigger = Popover.Trigger;
export const PopoverClose = Popover.Close;

/** The floating surface for popovers (template picker, link editor). Radix handles focus and dismissal: on open it focuses the first field. */
export function PopoverContent({
  className,
  side = "bottom",
  align = "start",
  sideOffset = 6,
  ...rest
}: ComponentProps<typeof Popover.Content>) {
  return (
    <Popover.Portal>
      <Popover.Content
        className={["bp-popover", className].filter(Boolean).join(" ")}
        side={side}
        align={align}
        sideOffset={sideOffset}
        collisionPadding={12}
        {...rest}
      />
    </Popover.Portal>
  );
}

/** A second thing a picker row can do besides being picked, such as editing it. */
export interface PickerAction<T> {
  /** Visible text, such as "Edit". */
  text: string;
  /** Accessible name for one row's button, such as "Edit Sponsor thank-you". */
  label: (item: T) => string;
  onSelect: (item: T) => void;
}

/**
 * The popover pairs a search box with a list that arrow keys move
 * through. Enter or a click picks. `note` replaces the list while it is loading, failed or empty.
 *
 * With `action`, each row also has a button (such as Edit). The buttons sit in a column beside the
 * list, not inside it, because a listbox may hold only options. Tab from the search box reaches the
 * highlighted row's button.
 *
 * `panel` replaces the search and list in place (for example, a form to edit the row an action was
 * for), so nothing opens over the page. While it shows, a click outside doesn't close the picker,
 * and Esc calls `onPanelDismiss`; then the list comes back with focus in the search box.
 */
export function SearchablePicker<T>({
  trigger,
  label,
  searchLabel,
  items,
  itemKey,
  itemText,
  renderItem,
  onPick,
  action,
  panel,
  onPanelDismiss,
  onOpenChange,
  note,
  side = "top",
}: {
  /** The button that opens the picker (rendered with asChild). */
  trigger: ReactNode;
  /** Accessible name of the list, e.g. "Templates". */
  label: string;
  /** Label and placeholder of the search box. */
  searchLabel: string;
  items: T[];
  itemKey: (item: T) => string;
  /** The text a search matches against. */
  itemText: (item: T) => string;
  renderItem: (item: T) => ReactNode;
  onPick: (item: T) => void;
  action?: PickerAction<T>;
  panel?: ReactNode;
  onPanelDismiss?: () => void;
  onOpenChange?: (open: boolean) => void;
  note?: ReactNode;
  side?: "top" | "bottom";
}) {
  const [open, setOpenState] = useState(false);
  const setOpen = (o: boolean) => {
    setOpenState(o);
    onOpenChange?.(o);
  };
  const search = useRef<HTMLInputElement>(null);
  // Back from the panel to the list: focus returns to the search box.
  const hadPanel = useRef(false);
  useEffect(() => {
    if (hadPanel.current && !panel) search.current?.focus();
    hadPanel.current = Boolean(panel);
  }, [panel]);
  const [q, setQ] = useState("");
  const [active, setActive] = useState(0);
  const listId = useId();
  const list = useRef<HTMLUListElement>(null);
  /** After a pick, `onPick` decides where focus goes (an editor's selection), not the trigger. */
  const picked = useRef(false);

  const shown = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return needle ? items.filter((i) => itemText(i).toLowerCase().includes(needle)) : items;
  }, [items, itemText, q]);
  const current = shown[active];
  const currentId = current !== undefined ? `${listId}-${itemKey(current)}` : undefined;

  // Arrow keys leave focus in the search box, so keep the highlighted row scrolled into view.
  useEffect(() => {
    if (!open || !currentId) return;
    list.current?.querySelector(`[id="${CSS.escape(currentId)}"]`)?.scrollIntoView({ block: "nearest" });
  }, [open, currentId]);

  const pick = (item: T | undefined) => {
    if (item === undefined) return;
    picked.current = true;
    setOpen(false);
    onPick(item);
  };

  const act = (item: T) => {
    if (!action) return;
    setActive(Math.max(0, shown.indexOf(item)));
    action.onSelect(item);
  };

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.key === "ArrowDown" || e.key === "ArrowUp") {
      e.preventDefault();
      if (!shown.length) return;
      setActive((i) => (i + (e.key === "ArrowDown" ? 1 : shown.length - 1)) % shown.length);
    } else if (e.key === "Enter") {
      e.preventDefault();
      pick(current);
    }
  };

  const options = (
    <ul
      ref={list}
      className="bp-options"
      role="listbox"
      id={listId}
      aria-label={label}
      style={action && shown.length ? { gridRow: `span ${shown.length}` } : undefined}
    >
      {note
        ? null
        : shown.map((item, i) => (
            // oxlint-disable-next-line jsx-a11y/click-events-have-key-events -- Combobox pattern (aria-activedescendant): focus stays in the search box, whose onKeyDown moves through and picks options.
            <li
              key={itemKey(item)}
              id={`${listId}-${itemKey(item)}`}
              role="option"
              aria-selected={i === active}
              className="bp-option"
              onMouseEnter={() => setActive(i)}
              onMouseDown={(e) => e.preventDefault()}
              onClick={() => pick(item)}
            >
              {renderItem(item)}
            </li>
          ))}
    </ul>
  );

  return (
    <Popover.Root
      open={open}
      onOpenChange={(o) => {
        setOpen(o);
        if (o) {
          setQ("");
          setActive(0);
        }
      }}
    >
      <Popover.Trigger asChild>{trigger}</Popover.Trigger>
      <PopoverContent
        side={side}
        sideOffset={8}
        className="bp-picker"
        data-panel={panel ? "" : undefined}
        onCloseAutoFocus={(e) => {
          if (!picked.current) return;
          picked.current = false;
          e.preventDefault();
        }}
        onInteractOutside={(e) => {
          if (panel) e.preventDefault();
        }}
        onEscapeKeyDown={(e) => {
          if (!panel) return;
          e.preventDefault();
          onPanelDismiss?.();
        }}
      >
        {panel ? (
          <div className="bp-picker-panel">{panel}</div>
        ) : (
          <>
            <SearchField
              ref={search}
              aria-label={searchLabel}
              placeholder={searchLabel}
              role="combobox"
              aria-expanded="true"
              aria-controls={listId}
              aria-activedescendant={currentId}
              value={q}
              onChange={(e) => {
                setQ(e.target.value);
                setActive(0);
              }}
              onKeyDown={onKeyDown}
            />
            {note ? (
              <div className="bp-picker-note">{note}</div>
            ) : shown.length === 0 ? (
              <p className="bp-picker-note">No match for {`“${q.trim()}”`}.</p>
            ) : null}
            {action && !note && shown.length ? (
              <div className="bp-options-scroll">
                {options}
                <div className="bp-option-actions" style={{ gridRow: `span ${shown.length}` }}>
                  {shown.map((item, i) => (
                    <Button
                      key={itemKey(item)}
                      variant="ghost"
                      size="sm"
                      className="bp-option-action"
                      // Only the highlighted row's button is in the tab order: Tab from the search box reaches it.
                      tabIndex={i === active ? 0 : -1}
                      data-active={i === active ? "" : undefined}
                      aria-label={action.label(item)}
                      onMouseEnter={() => setActive(i)}
                      onFocus={() => setActive(i)}
                      onClick={() => act(item)}
                    >
                      {action.text}
                    </Button>
                  ))}
                </div>
              </div>
            ) : (
              options
            )}
          </>
        )}
      </PopoverContent>
    </Popover.Root>
  );
}

/** Two-line option text for SearchablePicker: a name and a muted detail. */
export function OptionText({ name, detail }: { name: ReactNode; detail?: ReactNode }) {
  return (
    <>
      <span className="bp-option-name">{name}</span>
      {detail ? <span className="bp-option-detail">{detail}</span> : null}
    </>
  );
}

/**
 * Confirmation before an action, in place: it opens inside the row or section it is about, so
 * nothing is dimmed or blocked. Focus starts on Cancel; Escape cancels. Destructive by default;
 * `tone="primary"` for a confirm that isn't. The confirm button stays while `busy`, so an error can
 * be shown in place.
 */
export function InlineConfirm({
  title,
  children,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "danger",
  busyLabel,
  busy,
  error,
  onConfirm,
  onCancel,
}: {
  title: string;
  children: ReactNode;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  /** Shown on the confirm button while `busy`, e.g. "Deleting". */
  busyLabel: string;
  busy?: boolean;
  error?: string;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  const id = useId();
  const cancel = useRef<HTMLButtonElement>(null);
  useEffect(() => {
    // After the frame, so a menu that opened this has finished returning focus.
    const frame = requestAnimationFrame(() => cancel.current?.focus());
    return () => cancelAnimationFrame(frame);
  }, []);
  return (
    // oxlint-disable-next-line jsx-a11y/no-noninteractive-element-interactions -- Escape cancels, as the Cancel button does; the buttons inside handle their own keys
    <div
      className="bp-confirm"
      role="group"
      aria-labelledby={`${id}-title`}
      aria-describedby={`${id}-text`}
      onKeyDown={(e) => {
        if (e.key !== "Escape") return;
        e.preventDefault();
        e.stopPropagation();
        onCancel();
      }}
    >
      <p id={`${id}-title`} className="bp-confirm-title">
        {title}
      </p>
      <p id={`${id}-text`} className="bp-confirm-text">
        {children}
      </p>
      {error ? (
        <p className="bp-notice" data-tone="danger" role="alert">
          {error}
        </p>
      ) : null}
      <div className="bp-confirm-actions">
        <Button ref={cancel} variant="secondary" size="sm" onClick={onCancel}>
          {cancelLabel}
        </Button>
        <Button variant={tone} size="sm" onClick={onConfirm} disabled={busy}>
          {busy ? busyLabel : confirmLabel}
        </Button>
      </div>
    </div>
  );
}
