import { useImperativeHandle, useLayoutEffect, useRef, useState, type ClipboardEvent, type KeyboardEvent, type ReactNode, type Ref } from "react";
import type { Address } from "@/api/types";
import { ChipRow } from "@/design";
import { invalidMessage, mergeRecipients, parseRecipients } from "./recipients";

export interface RecipientFieldHandle {
  /** Turns any typed text into chips. Returns the full list, or undefined if typed text is not an address. */
  commit(): Address[] | undefined;
  focus(): void;
}


/**
 * Recipients for To and Cc, drawn by the design system's ChipRow. Enter, comma, Tab,
 * blur or paste turns text into chips; anything that is not an address stays in the field and is
 * named in an error linked to it.
 */
export function RecipientField({
  ref,
  id,
  label,
  value,
  onChange,
  disabled,
  trailing,
  autoFocus,
  externalError,
}: {
  ref?: Ref<RecipientFieldHandle>;
  id: string;
  label: string;
  value: Address[];
  onChange: (next: Address[]) => void;
  disabled?: boolean;
  trailing?: ReactNode;
  autoFocus?: boolean;
  /** An error from the composer, e.g. "Add at least one recipient." */
  externalError?: string;
}) {
  const [text, setText] = useState("");
  const [error, setError] = useState<string>();
  const input = useRef<HTMLInputElement>(null);
  // Two commits can land before a re-render (a paste, then blur), so commits read and write this.
  const valueRef = useRef(value);
  useLayoutEffect(() => {
    valueRef.current = value;
  }, [value]);

  const commitText = (raw: string): Address[] | undefined => {
    if (!raw.trim()) {
      setError(undefined);
      return valueRef.current;
    }
    const { valid, invalid } = parseRecipients(raw);
    const next = mergeRecipients(valueRef.current, valid);
    if (valid.length) onChange(next);
    valueRef.current = next;
    setText(invalid.join(", "));
    setError(invalid.length ? invalidMessage(invalid) : undefined);
    return invalid.length ? undefined : next;
  };

  useImperativeHandle(ref, () => ({ commit: () => commitText(input.current?.value ?? text), focus: () => input.current?.focus() }));

  const onKeyDown = (e: KeyboardEvent<HTMLInputElement>) => {
    if (e.nativeEvent.isComposing) return;
    if ((e.key === "Enter" && !e.metaKey && !e.ctrlKey) || e.key === "," || e.key === ";" || (e.key === "Tab" && text.trim())) {
      if (e.key !== "Tab" || text.trim()) e.preventDefault();
      if (e.key === "Enter" && !text.trim()) return;
      commitText(text);
      return;
    }
    if (e.key === "Backspace" && !text && value.length) {
      e.preventDefault();
      onChange(value.slice(0, -1));
    }
  };

  const onPaste = (e: ClipboardEvent<HTMLInputElement>) => {
    const pasted = e.clipboardData.getData("text/plain");
    if (!/[,;\n<]|\s\S/.test(pasted.trim())) return; // A single address: let the field take it as typed text.
    e.preventDefault();
    commitText(`${text} ${pasted}`);
  };

  const errorText = error ?? externalError;

  return (
    <ChipRow
      ref={input}
      id={id}
      label={label}
      people={value}
      error={errorText}
      trailing={trailing}
      onRemove={
        disabled
          ? undefined
          : (a) => {
              onChange(value.filter((x) => x.address !== a.address));
              input.current?.focus();
            }
      }
      inputProps={{
        autoFocus,
        disabled,
        value: text,
        placeholder: value.length ? "" : "name@example.org",
        onChange: (e) => {
          setText(e.target.value);
          if (error) setError(undefined);
        },
        onKeyDown,
        onPaste,
        onBlur: () => commitText(text),
      }}
    />
  );
}
