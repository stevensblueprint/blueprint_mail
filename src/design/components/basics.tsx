import { forwardRef, useState, type ButtonHTMLAttributes, type InputHTMLAttributes, type ReactNode } from "react";
import * as Tooltip from "@radix-ui/react-tooltip";
import { Search, X } from "lucide-react";
import type { Address } from "@/api/types";
import { avatarTint, displayName, initials, isOrganisation, mailboxColor } from "@/lib/format";

type ButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  variant?: "primary" | "secondary" | "quiet" | "ghost" | "danger";
  size?: "sm" | "md";
};

export const Button = forwardRef<HTMLButtonElement, ButtonProps>(function Button(
  { variant = "secondary", size = "md", className, type = "button", ...rest },
  ref,
) {
  return (
    <button
      ref={ref}
      type={type}
      className={["bp-btn", className].filter(Boolean).join(" ")}
      data-variant={variant}
      data-size={size}
      {...rest}
    />
  );
});

type IconButtonProps = ButtonHTMLAttributes<HTMLButtonElement> & {
  label: string;
  shortcut?: string;
  /** Where the tooltip opens; a vertical rail uses "right" so it never covers the next icon. */
  tooltipSide?: "top" | "right" | "bottom" | "left";
};

/** Icon-only button. `label` is both the accessible name and the tooltip. */
export const IconButton = forwardRef<HTMLButtonElement, IconButtonProps>(function IconButton(
  { label, shortcut, tooltipSide, children, type = "button", ...rest },
  ref,
) {
  return (
    <Tooltip.Root delayDuration={400}>
      <Tooltip.Trigger asChild>
        <button ref={ref} type={type} className="bp-icon-btn" aria-label={label} {...rest}>
          {children}
        </button>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content className="bp-tooltip" side={tooltipSide} sideOffset={6}>
          {label}
          {shortcut ? <span className="bp-tooltip-key">{shortcut}</span> : null}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
});

export function TooltipProvider({ children }: { children: ReactNode }) {
  return <Tooltip.Provider>{children}</Tooltip.Provider>;
}

export function Kbd({ keys, children }: { keys: string[]; children?: ReactNode }) {
  return (
    <span className="bp-kbd">
      {keys.map((k) => (
        <kbd key={k}>{k}</kbd>
      ))}
      {children ? <span className="bp-kbd-label">{children}</span> : null}
    </span>
  );
}

export type AvatarSize = 24 | 28 | 32 | 48 | 64;

/**
 * A person's initials on one of eight token tints, stable per address. People are circles;
 * organisations (no personal name, or a role address such as no-reply@) are rounded squares.
 *
 * `ring` marks a team member: a ring in the colour of that mailbox, the slot their photo fills.
 * `photoUrl` shows that photo instead of the initials; if it fails to load, the initials stay.
 */
export function Avatar({
  person,
  size = 32,
  ring,
  photoUrl,
  onPhotoError,
}: {
  person: Address;
  size?: AvatarSize;
  /** Mailbox id whose colour rings a team member's avatar. */
  ring?: string;
  photoUrl?: string;
  /** The photo didn't load (its link may have expired): initials show meanwhile. */
  onPhotoError?: () => void;
}) {
  const [failed, setFailed] = useState<string>();
  const photo = photoUrl && failed !== photoUrl ? photoUrl : undefined;
  return (
    <span
      className="bp-avatar"
      data-size={size}
      data-shape={isOrganisation(person) ? "org" : "person"}
      data-tint={avatarTint(person.address)}
      data-ring={ring ? "" : undefined}
      style={ring ? { ["--bp-avatar-ring" as string]: mailboxColor(ring) } : undefined}
      aria-hidden="true"
    >
      {photo ? (
        <img
          src={photo}
          alt=""
          draggable={false}
          onError={() => {
            setFailed(photo);
            onPhotoError?.();
          }}
        />
      ) : (
        initials(person)
      )}
    </span>
  );
}

export function MailboxDot({ mailboxId, label }: { mailboxId: string; label?: string }) {
  return (
    <span
      className="bp-mb-dot"
      style={{ ["--bp-mb-color" as string]: mailboxColor(mailboxId) }}
      role={label ? "img" : undefined}
      aria-label={label}
      aria-hidden={label ? undefined : true}
    />
  );
}

export function Chip({
  person,
  onRemove,
  tone,
}: {
  person: Address;
  onRemove?: () => void;
  tone?: "identity";
}) {
  const name = displayName(person);
  return (
    <span className="bp-chip" data-tone={tone} title={person.address}>
      <Avatar person={person} size={24} />
      <span>{name}</span>
      {onRemove ? (
        <button type="button" onClick={onRemove} aria-label={`Remove ${name}`}>
          <X />
        </button>
      ) : null}
    </span>
  );
}

export function Highlight({ text, query }: { text: string; query?: string }) {
  const q = query?.trim();
  if (!q) return <>{text}</>;
  const lower = text.toLowerCase();
  const needle = q.toLowerCase();
  const out: ReactNode[] = [];
  let from = 0;
  for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, from)) {
    if (at > from) out.push(text.slice(from, at));
    out.push(
      <mark className="bp-mark" key={at}>
        {text.slice(at, at + needle.length)}
      </mark>,
    );
    from = at + needle.length;
  }
  out.push(text.slice(from));
  return <>{out}</>;
}

export const TextInput = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function TextInput(
  { className, ...rest },
  ref,
) {
  return <input ref={ref} className={["bp-input", className].filter(Boolean).join(" ")} {...rest} />;
});

export function Field({
  id,
  label,
  hint,
  error,
  children,
}: {
  id: string;
  label: string;
  hint?: string;
  error?: string;
  children: ReactNode;
}) {
  return (
    <div className="bp-field">
      <label htmlFor={id}>{label}</label>
      {children}
      {error ? (
        <p id={`${id}-error`} data-error>
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`}>{hint}</p>
      ) : null}
    </div>
  );
}

export const SearchField = forwardRef<HTMLInputElement, InputHTMLAttributes<HTMLInputElement>>(function SearchField(
  props,
  ref,
) {
  return (
    <div className="bp-search">
      <Search aria-hidden="true" />
      <input ref={ref} type="search" className="bp-input" autoComplete="off" spellCheck={false} {...props} />
    </div>
  );
});

export function Segmented<T extends string>({
  label,
  value,
  options,
  onChange,
}: {
  label: string;
  value: T;
  options: { value: T; label: string }[];
  onChange: (value: T) => void;
}) {
  return (
    <div className="bp-segment" role="group" aria-label={label}>
      {options.map((o) => (
        <button key={o.value} type="button" aria-pressed={o.value === value} onClick={() => onChange(o.value)}>
          {o.label}
        </button>
      ))}
    </div>
  );
}
