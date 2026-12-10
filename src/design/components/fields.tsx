import { forwardRef, useRef, type InputHTMLAttributes, type ReactNode } from "react";
import { ChevronDown } from "lucide-react";
import type { Address, MailboxSummary } from "@/api/types";
import { Chip, MailboxDot } from "./basics";
import { MenuContent, MenuLabel, MenuRadioGroup, MenuRadioItem, MenuRoot, MenuTrigger } from "./menu";

/**
 * A composer header row has a short label, a value and an
 * optional control at the end (for example "Cc"). Pass `htmlFor` when the value is one input;
 * otherwise pass `labelId` and label the value's group with it.
 */
export function FieldRow({
  label,
  htmlFor,
  labelId,
  invalid,
  trailing,
  children,
}: {
  label: string;
  htmlFor?: string;
  labelId?: string;
  invalid?: boolean;
  trailing?: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="bp-field-row" data-invalid={invalid ? "" : undefined}>
      {htmlFor ? (
        <label className="bp-field-row-label" htmlFor={htmlFor} id={labelId}>
          {label}
        </label>
      ) : (
        <span className="bp-field-row-label" id={labelId}>
          {label}
        </span>
      )}
      <div className="bp-field-row-body">{children}</div>
      {trailing ? <div className="bp-field-row-trailing">{trailing}</div> : null}
    </div>
  );
}

/**
 * A labelled row of people chips followed by a text input (recipients). Parsing what is typed
 * belongs to the caller; this draws the chips, the input and a field-linked error.
 */
export const ChipRow = forwardRef<
  HTMLInputElement,
  {
    id: string;
    label: string;
    people: Address[];
    onRemove?: (person: Address) => void;
    error?: string;
    trailing?: ReactNode;
    inputProps: Omit<InputHTMLAttributes<HTMLInputElement>, "id" | "aria-invalid" | "aria-describedby">;
  }
>(function ChipRow({ id, label, people, onRemove, error, trailing, inputProps }, ref) {
  const own = useRef<HTMLInputElement | null>(null);
  const errorId = `${id}-error`;
  return (
    <FieldRow label={label} htmlFor={id} invalid={Boolean(error)} trailing={trailing}>
      {/* oxlint-disable-next-line jsx-a11y/click-events-have-key-events, jsx-a11y/no-static-element-interactions -- Pointer convenience only: a click on the empty part of the row focuses its input, which keyboard users reach with Tab. */}
      <div className="bp-chip-row" onClick={(e) => e.target === e.currentTarget && own.current?.focus()}>
        {people.map((p) => (
          <Chip key={p.address} person={p} onRemove={onRemove ? () => onRemove(p) : undefined} />
        ))}
        <input
          ref={(el) => {
            own.current = el;
            if (typeof ref === "function") ref(el);
            else if (ref) ref.current = el;
          }}
          id={id}
          className="bp-chip-input"
          type="text"
          inputMode="email"
          autoComplete="off"
          autoCapitalize="off"
          spellCheck={false}
          aria-invalid={error ? true : undefined}
          aria-describedby={error ? errorId : undefined}
          {...inputProps}
        />
      </div>
      {error ? (
        <p id={errorId} className="bp-field-row-error">
          {error}
        </p>
      ) : null}
    </FieldRow>
  );
});

/**
 * The From field shows the mailbox's dot and address. With more than one
 * choice it opens a menu of mailboxes; otherwise it is plain text.
 */
export function MailboxChip({
  id,
  mailbox,
  choices,
  onChange,
  disabled,
  menuLabel,
  emptyText,
}: {
  id: string;
  mailbox: MailboxSummary | undefined;
  choices?: MailboxSummary[];
  onChange?: (mailboxId: string) => void;
  disabled?: boolean;
  /** Heading of the menu, e.g. "Send from". */
  menuLabel: string;
  /** Shown when there is no mailbox, e.g. "No mailbox can send". */
  emptyText: string;
}) {
  const content = mailbox ? (
    <>
      <MailboxDot mailboxId={mailbox.id} />
      <span className="bp-mailbox-chip-text">{mailbox.address}</span>
    </>
  ) : (
    <span className="bp-mailbox-chip-text">{emptyText}</span>
  );
  if (!choices || choices.length < 2 || !onChange) {
    return (
      <span className="bp-mailbox-chip" id={id}>
        {content}
      </span>
    );
  }
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <button
          type="button"
          className="bp-mailbox-chip"
          id={id}
          disabled={disabled}
          aria-label={`${menuLabel} ${mailbox?.address ?? ""}. Change mailbox`}
        >
          {content}
          <ChevronDown className="bp-mailbox-chip-chevron" aria-hidden="true" />
        </button>
      </MenuTrigger>
      <MenuContent label={menuLabel}>
        <MenuLabel>{menuLabel}</MenuLabel>
        <MenuRadioGroup value={mailbox?.id ?? ""} onChange={onChange}>
          {choices.map((m) => (
            <MenuRadioItem key={m.id} value={m.id}>
              <MailboxDot mailboxId={m.id} />
              {m.address}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
      </MenuContent>
    </MenuRoot>
  );
}
