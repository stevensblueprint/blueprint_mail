import type { ReactNode } from "react";
import * as Dropdown from "@radix-ui/react-dropdown-menu";
import { Check, ChevronDown } from "lucide-react";
import { Button } from "./basics";

export const MenuRoot = Dropdown.Root;
export const MenuTrigger = Dropdown.Trigger;

export function MenuContent({
  children,
  align = "start",
  side = "bottom",
  label,
  wide,
  onCloseAutoFocus,
}: {
  children: ReactNode;
  align?: "start" | "end";
  side?: "top" | "right" | "bottom" | "left";
  /** Accessible name when the trigger's own name does not describe the menu. */
  label?: string;
  /** Wider menu for rows with a count at the end (mailbox switcher). */
  wide?: boolean;
  /** Call `preventDefault` to keep focus off the trigger, when the chosen item moves it elsewhere. */
  onCloseAutoFocus?: (event: Event) => void;
}) {
  return (
    <Dropdown.Portal>
      <Dropdown.Content
        className="bp-menu"
        data-wide={wide || undefined}
        align={align}
        side={side}
        sideOffset={6}
        collisionPadding={12}
        aria-label={label}
        onCloseAutoFocus={onCloseAutoFocus}
      >
        {children}
      </Dropdown.Content>
    </Dropdown.Portal>
  );
}

export function MenuItem({
  children,
  icon,
  hint,
  disabled,
  onSelect,
}: {
  children: ReactNode;
  icon?: ReactNode;
  hint?: ReactNode;
  disabled?: boolean;
  onSelect?: () => void;
}) {
  return (
    <Dropdown.Item className="bp-menu-item" disabled={disabled} onSelect={onSelect}>
      {icon}
      {children}
      {hint ? <span className="bp-menu-hint">{hint}</span> : null}
    </Dropdown.Item>
  );
}

/** A single choice among options, e.g. "Sidebar style". */
export function MenuRadioGroup({
  value,
  onChange,
  children,
}: {
  value: string;
  onChange: (value: string) => void;
  children: ReactNode;
}) {
  return (
    <Dropdown.RadioGroup value={value} onValueChange={onChange}>
      {children}
    </Dropdown.RadioGroup>
  );
}

export function MenuRadioItem({ value, children, hint }: { value: string; children: ReactNode; hint?: ReactNode }) {
  return (
    <Dropdown.RadioItem className="bp-menu-item" data-radio="" value={value}>
      <span className="bp-menu-check" aria-hidden="true">
        <Dropdown.ItemIndicator>
          <Check />
        </Dropdown.ItemIndicator>
      </span>
      {children}
      {hint ? <span className="bp-menu-hint">{hint}</span> : null}
    </Dropdown.RadioItem>
  );
}

export function MenuLabel({ children }: { children: ReactNode }) {
  return <Dropdown.Label className="bp-menu-label">{children}</Dropdown.Label>;
}

export function MenuSeparator() {
  return <Dropdown.Separator className="bp-menu-sep" />;
}

export function SplitButton({
  children,
  onClick,
  disabled,
  menuLabel,
  menu,
  keyShortcuts,
}: {
  children: ReactNode;
  onClick: () => void;
  disabled?: boolean;
  menuLabel: string;
  menu: ReactNode;
  /** aria-keyshortcuts for the main action. */
  keyShortcuts?: string;
}) {
  return (
    <span className="bp-split">
      <Button variant="primary" onClick={onClick} disabled={disabled} aria-keyshortcuts={keyShortcuts}>
        {children}
      </Button>
      <MenuRoot>
        <MenuTrigger asChild>
          <Button variant="primary" aria-label={menuLabel} disabled={disabled}>
            <ChevronDown />
          </Button>
        </MenuTrigger>
        <MenuContent align="end">{menu}</MenuContent>
      </MenuRoot>
    </span>
  );
}
