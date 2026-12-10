import { useId, useRef, useState, type ReactNode } from "react";
import { ApiFailure } from "@/api/client";
import { Button, Field, TextInput } from "@/design";
import { RichEditor, type RichEditorHandle } from "@/features/editor/RichEditor";
import { cleanHtml } from "@/features/editor/clean";
import { age } from "@/lib/format";

/** Why a list (signatures, templates) could not load. */
export function loadError(err: unknown): string {
  if (err instanceof ApiFailure && err.status === 401) return "Your session ended. Sign in again to continue.";
  return "Couldn’t load this. Check your connection, then reload the page.";
}

/** "just now", "12m ago", "3h ago", "on Mar 2". */
export function ago(iso: string): string {
  const a = age(iso);
  if (a === "now") return "just now";
  return /^\d+[mhd]$/.test(a) ? `${a} ago` : `on ${a}`;
}

/** Plain text of stored HTML, for one-line previews. */
export function previewText(html: string): string {
  const doc = new DOMParser().parseFromString(cleanHtml(html), "text/html");
  doc.querySelectorAll("p, li, br, h1, h2, h3, blockquote").forEach((el) => el.after("\u0000"));
  return (doc.body.textContent ?? "")
    .split("\u0000")
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean)
    .join(" · ");
}

/** Rendered preview of stored HTML (cleaned to the editor's allow-list first). */
export function HtmlPreview({ html, label }: { html: string; label: string }) {
  return <div className="set-preview" role="group" aria-label={label} dangerouslySetInnerHTML={{ __html: cleanHtml(html) }} />;
}

export interface SnippetValues {
  name: string;
  subject: string;
  html: string;
  isDefault: boolean;
}

type FieldErrors = Partial<Record<"name" | "subject" | "html" | "form", string>>;

/** Puts an API validation message next to the field it is about. */
export function errorsFrom(err: unknown, what: "signature" | "template"): FieldErrors {
  if (err instanceof ApiFailure && err.code === "invalid") {
    const m = err.message;
    if (/name/i.test(m)) return { name: m };
    if (/subject/i.test(m)) return { subject: m };
    if (/empty|too long/i.test(m)) return { html: m };
    return { form: m };
  }
  if (err instanceof ApiFailure && err.status === 401) return { form: "Your session ended, so this wasn’t saved. Copy your text, then sign in again." };
  return { form: `The ${what} wasn’t saved. Check your connection and try again.` };
}

/** Layout the editor can't keep: tables, styled spans, inline styles. */
const LAID_OUT = /<(table|td|span)\b|\sstyle\s*=/i;

/** Name, optional subject, rich text and (for signatures) the default switch. */
export function SnippetForm({
  kind,
  initial,
  submitLabel,
  saving,
  errors,
  onSubmit,
  onCancel,
  above,
}: {
  kind: "signature" | "template";
  initial: SnippetValues;
  submitLabel: string;
  saving: boolean;
  errors: FieldErrors;
  onSubmit: (values: SnippetValues) => void;
  onCancel: () => void;
  above?: ReactNode;
}) {
  const uid = useId();
  const [name, setName] = useState(initial.name);
  const [subject, setSubject] = useState(initial.subject);
  const [isDefault, setIsDefault] = useState(initial.isDefault);
  const [toolbar, setToolbar] = useState(true);
  const [local, setLocal] = useState<FieldErrors>({});
  const editor = useRef<RichEditorHandle>(null);
  /** The text was edited here. Until it is, a save sends the stored HTML as it was. */
  const edited = useRef(false);
  const shown = { ...errors, ...local };
  const label = kind === "signature" ? "Signature" : "Template";
  // The editor keeps text formatting only: a signature laid out in a table, or with colours,
  // loses that layout once its text is edited here. Renaming it or making it the default doesn't.
  const laidOut = kind === "signature" && LAID_OUT.test(initial.html);

  const submit = () => {
    const html = edited.current || !initial.html ? (editor.current?.getHtml() ?? "") : initial.html;
    const next: FieldErrors = {};
    if (!name.trim()) next.name = `Give the ${kind} a name.`;
    if (editor.current?.isBlank() !== false) next.html = `Write the ${kind} first.`;
    setLocal(next);
    if (next.name) return document.getElementById(`${uid}-name`)?.focus();
    if (next.html) return editor.current?.focus();
    onSubmit({ name: name.trim(), subject: subject.trim(), html, isDefault });
  };

  return (
    <form
      className="set-form"
      noValidate
      onSubmit={(e) => {
        e.preventDefault();
        submit();
      }}
    >
      {above}
      <Field id={`${uid}-name`} label="Name" error={shown.name}>
        <TextInput
          id={`${uid}-name`}
          value={name}
          maxLength={80}
          autoComplete="off"
          aria-invalid={shown.name ? true : undefined}
          aria-describedby={shown.name ? `${uid}-name-error` : undefined}
          onChange={(e) => {
            setName(e.target.value);
            setLocal((l) => ({ ...l, name: undefined }));
          }}
        />
      </Field>
      {kind === "template" ? (
        <Field id={`${uid}-subject`} label="Subject (optional)" hint="Fills in a new email’s subject if it’s empty." error={shown.subject}>
          <TextInput
            id={`${uid}-subject`}
            value={subject}
            maxLength={200}
            autoComplete="off"
            aria-invalid={shown.subject ? true : undefined}
            aria-describedby={shown.subject ? `${uid}-subject-error` : `${uid}-subject-hint`}
            onChange={(e) => setSubject(e.target.value)}
          />
        </Field>
      ) : null}
      <div className="bp-field">
        <span className="set-label" id={`${uid}-body-label`}>
          {label}
        </span>
        <div className="set-editor" data-invalid={shown.html ? "" : undefined}>
          <RichEditor
            ref={editor}
            id={`${uid}-body`}
            label={label}
            describedBy={`${uid}-body-error`}
            initialHtml={initial.html}
            minRows={kind === "signature" ? 4 : 8}
            placeholder={kind === "signature" ? "Your name, role and links" : "Write text the E-Board sends often"}
            toolbarVisible={toolbar}
            onToolbarVisibleChange={setToolbar}
            onChange={() => {
              edited.current = true;
              setLocal((l) => ({ ...l, html: undefined }));
            }}
          />
        </div>
        {laidOut ? (
          <p className="set-hint" id={`${uid}-layout-hint`}>
            Editing the text here removes this signature’s table layout and colors. Renaming it or making it your default keeps them.
          </p>
        ) : null}
        <p id={`${uid}-body-error`} data-error="" hidden={!shown.html}>
          {shown.html}
        </p>
      </div>
      {kind === "signature" ? (
        <label className="set-check">
          <input type="checkbox" checked={isDefault} onChange={(e) => setIsDefault(e.target.checked)} />
          <span>
            Use as my default
            <span className="set-check-hint">It’s added to new emails and replies.</span>
          </span>
        </label>
      ) : null}
      {shown.form ? (
        <p className="bp-notice" data-tone="danger" role="alert">
          {shown.form}
        </p>
      ) : null}
      <div className="set-actions">
        <Button variant="secondary" onClick={onCancel}>
          Cancel
        </Button>
        <Button variant="primary" type="submit" disabled={saving}>
          {saving ? "Saving" : submitLabel}
        </Button>
      </div>
    </form>
  );
}
