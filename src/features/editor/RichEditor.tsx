import { useEffect, useId, useImperativeHandle, useLayoutEffect, useRef, useState, type KeyboardEvent, type ReactNode, type Ref } from "react";
import { EditorContent, useEditor, useEditorState, type Editor } from "@tiptap/react";
import StarterKit from "@tiptap/starter-kit";
import Image from "@tiptap/extension-image";
import { Placeholder } from "@tiptap/extensions";
import {
  Bold,
  Heading2,
  Italic,
  Link2,
  List,
  ListOrdered,
  RemoveFormatting,
  Strikethrough,
  TextQuote,
  Underline,
} from "lucide-react";
import { Button, IconButton, PopoverContent, PopoverRoot, PopoverTrigger } from "@/design";
import { ariaShortcut, formatShortcut, isModOnly, type ShortcutKey } from "@/lib/platform";
import { cleanHtml, fillInKey, fillInPrompt, isBlankHtml, PLACEHOLDER, safeHref } from "./clean";
import { FillIn, fillInPositions, focusFillInAt } from "./fillInNode";
import "./editor.css";

export interface RichEditorHandle {
  /** Inserts HTML at the cursor (cleaned to the allow-list first). */
  insertHtml(html: string): void;
  /**
   * Inserts a template's HTML at the cursor, then focuses its first fill-in chip (see FillIn) so
   * typing fills it in (unless `focusFillIn` is false). Returns false when it has none.
   */
  insertTemplate(html: string, focusFillIn?: boolean): boolean;
  /** How many fill-in chips are still unfilled. */
  fillInCount(): number;
  /**
   * Turns any of these template fill-ins found as plain text ("[organization]", however it is
   * formatted, pasted or brought back) into chips again. Returns how many it found.
   */
  markFillIns(names: readonly string[]): number;
  /** Replaces the whole document without adding an undo step. */
  setHtml(html: string): void;
  getHtml(): string;
  isBlank(): boolean;
  focus(): void;
}

const LINK_KEYS: ShortcutKey[] = ["Mod", "K"];

/**
 * Rich text editor (Tiptap). Its schema is the allow-list: anything pasted or loaded that the
 * schema has no place for is dropped, and pasted HTML is cleaned first (Word, Google Docs, Gmail).
 * Output is HTML the mail API's composeBody() keeps as is.
 */
export function RichEditor({
  ref,
  id,
  label,
  describedBy,
  initialHtml = "",
  placeholder,
  onChange,
  toolbarVisible,
  onToolbarVisibleChange,
  disabled,
  readOnly,
  minRows = 6,
}: {
  ref?: Ref<RichEditorHandle>;
  id: string;
  /** Accessible name of the text area. */
  label: string;
  describedBy?: string;
  initialHtml?: string;
  placeholder?: string;
  onChange?: (html: string) => void;
  toolbarVisible: boolean;
  onToolbarVisibleChange?: (visible: boolean) => void;
  disabled?: boolean;
  /** Not editable for now (a send in flight), without looking disabled. */
  readOnly?: boolean;
  minRows?: number;
}) {
  const [linkOpen, setLinkOpen] = useState(false);
  // The editor is created once; its callbacks read the latest props through these refs.
  const toolbarRef = useRef(onToolbarVisibleChange);
  const changeRef = useRef(onChange);
  useLayoutEffect(() => {
    toolbarRef.current = onToolbarVisibleChange;
    changeRef.current = onChange;
  });

  const editor = useEditor({
    immediatelyRender: true,
    shouldRerenderOnTransaction: false,
    editable: !disabled,
    extensions: [
      StarterKit.configure({
        heading: { levels: [1, 2, 3] },
        code: false,
        codeBlock: false,
        link: {
          openOnClick: false,
          autolink: true,
          linkOnPaste: true,
          markdownLinks: false,
          defaultProtocol: "https",
          // No extra autolink schemes: registering them again for a second editor on the page (the
          // template editor inside the picker) makes linkify warn. Typed addresses still autolink as
          // mailto:, and tel: links can be added with the link button (isAllowedUri).
          isAllowedUri: (url) => safeHref(url) !== undefined,
          HTMLAttributes: { target: null, rel: null, class: null },
        },
      }),
      Image.configure({ inline: true, allowBase64: true }),
      Placeholder.configure({ placeholder: placeholder ?? "" }),
      FillIn,
    ],
    content: initialHtml ? cleanHtml(initialHtml) : "",
    editorProps: {
      attributes: {
        id,
        class: "ed-content",
        role: "textbox",
        "aria-multiline": "true",
        "aria-label": label,
        ...(describedBy ? { "aria-describedby": describedBy } : {}),
        style: `--ed-min-rows: ${minRows}`,
      },
      transformPastedHTML: (html) => cleanHtml(html),
      // Mod-K opens the link popover (and shows the toolbar it lives in).
      handleKeyDown: (_view, event) => {
        if (event.key.toLowerCase() !== "k" || !isModOnly(event)) return false;
        event.preventDefault();
        toolbarRef.current?.(true);
        setLinkOpen(true);
        return true;
      },
    },
    onUpdate: ({ editor: e }) => changeRef.current?.(e.getHTML()),
  });

  useEffect(() => {
    // No update event: locking for a send is not an edit (it would clear "Sent").
    editor?.setEditable(!disabled && !readOnly, false);
  }, [editor, disabled, readOnly]);
  // Locked, the toolbar is too: its commands change the document even when it isn't editable. An
  // open link box closes, and stays closed once the lock lifts.
  const locked = Boolean(disabled || readOnly);
  const [wasLocked, setWasLocked] = useState(locked);
  if (locked !== wasLocked) {
    setWasLocked(locked);
    if (locked) setLinkOpen(false);
  }

  useImperativeHandle(
    ref,
    () => ({
      insertHtml(html) {
        if (!editor) return;
        editor.chain().focus().insertContent(cleanHtml(html)).run();
      },
      insertTemplate(html, focusFillIn = true) {
        if (!editor) return false;
        const start = editor.state.selection.from;
        editor.chain().focus().insertContent(cleanHtml(html)).run();
        const first = fillInPositions(editor, start)[0] ?? fillInPositions(editor)[0];
        if (first === undefined) return false;
        if (focusFillIn) focusFillInAt(editor, first);
        return true;
      },
      fillInCount: () => (editor ? fillInPositions(editor).length : 0),
      markFillIns(names) {
        if (!editor || !names.length) return 0;
        const found = placeholderRanges(editor, names);
        if (!found.length) return 0;
        const tr = editor.state.tr;
        for (const f of found.toReversed()) tr.replaceWith(f.from, f.to, editor.schema.nodes.fillIn!.create({ prompt: f.prompt }));
        editor.view.dispatch(tr);
        return found.length;
      },
      setHtml(html) {
        // An explicit empty paragraph keeps a valid text cursor (an empty string leaves it on the document).
        editor?.commands.setContent(cleanHtml(html) || "<p></p>", { emitUpdate: false });
      },
      getHtml: () => editor?.getHTML() ?? "",
      isBlank: () => isBlankHtml(editor?.getHTML() ?? ""),
      focus: () => editor?.commands.focus(),
    }),
    [editor],
  );

  return (
    <div className="ed" data-disabled={disabled ? "" : undefined}>
      {toolbarVisible && editor ? (
        <Toolbar editor={editor} linkOpen={linkOpen} onLinkOpenChange={setLinkOpen} disabled={locked} />
      ) : null}
      <EditorContent editor={editor} />
    </div>
  );
}

/**
 * Where any of `names` sits as plain "[...]" text, across bold, italic and links but never across a
 * paragraph, line break, image or chip (each counts as one character that can't be in a name).
 */
function placeholderRanges(editor: Editor, names: readonly string[]): { from: number; to: number; prompt: string }[] {
  const wanted = new Set(names.map(fillInKey));
  const found: { from: number; to: number; prompt: string }[] = [];
  editor.state.doc.descendants((node, pos) => {
    if (!node.isTextblock) return true;
    let text = "";
    node.forEach((child) => {
      text += child.isText ? (child.text ?? "") : "\uFFFC";
    });
    for (const m of text.matchAll(new RegExp(PLACEHOLDER.source, "g"))) {
      const prompt = fillInPrompt(m[0]);
      if (m[0].includes("\uFFFC") || !prompt || !wanted.has(fillInKey(prompt))) continue;
      found.push({ from: pos + 1 + m.index, to: pos + 1 + m.index + m[0].length, prompt });
    }
    return false;
  });
  return found;
}

type Item = {
  key: string;
  label: string;
  /** TipTap's own key binding for the command, shown in the tooltip. */
  keys: ShortcutKey[];
  icon: ReactNode;
  run: (e: Editor) => void;
  active: (e: Editor) => boolean;
};

const ITEMS: Item[] = [
  { key: "bold", label: "Bold", keys: ["Mod", "B"], icon: <Bold />, run: (e) => e.chain().focus().toggleBold().run(), active: (e) => e.isActive("bold") },
  { key: "italic", label: "Italic", keys: ["Mod", "I"], icon: <Italic />, run: (e) => e.chain().focus().toggleItalic().run(), active: (e) => e.isActive("italic") },
  { key: "underline", label: "Underline", keys: ["Mod", "U"], icon: <Underline />, run: (e) => e.chain().focus().toggleUnderline().run(), active: (e) => e.isActive("underline") },
  { key: "strike", label: "Strikethrough", keys: ["Mod", "Shift", "S"], icon: <Strikethrough />, run: (e) => e.chain().focus().toggleStrike().run(), active: (e) => e.isActive("strike") },
  { key: "heading", label: "Heading", keys: ["Mod", "Alt", "2"], icon: <Heading2 />, run: (e) => e.chain().focus().toggleHeading({ level: 2 }).run(), active: (e) => e.isActive("heading") },
  { key: "bullets", label: "Bulleted list", keys: ["Mod", "Shift", "8"], icon: <List />, run: (e) => e.chain().focus().toggleBulletList().run(), active: (e) => e.isActive("bulletList") },
  { key: "numbers", label: "Numbered list", keys: ["Mod", "Shift", "7"], icon: <ListOrdered />, run: (e) => e.chain().focus().toggleOrderedList().run(), active: (e) => e.isActive("orderedList") },
  { key: "quote", label: "Quote", keys: ["Mod", "Shift", "B"], icon: <TextQuote />, run: (e) => e.chain().focus().toggleBlockquote().run(), active: (e) => e.isActive("blockquote") },
];

/** `disabled` while the text is locked (a send in flight): its commands would change the text anyway. */
function Toolbar({
  editor,
  linkOpen,
  onLinkOpenChange,
  disabled,
}: {
  editor: Editor;
  linkOpen: boolean;
  onLinkOpenChange: (open: boolean) => void;
  disabled: boolean;
}) {
  const state = useEditorState({
    editor,
    selector: ({ editor: e }) => ({
      active: Object.fromEntries(ITEMS.map((i) => [i.key, i.active(e)])) as Record<string, boolean>,
      link: e.isActive("link"),
      href: (e.getAttributes("link").href as string | undefined) ?? "",
    }),
  });
  const bar = useRef<HTMLDivElement>(null);

  // Toolbar pattern: one tab stop, arrow keys move between buttons.
  const onKeyDown = (ev: KeyboardEvent<HTMLDivElement>) => {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(ev.key)) return;
    const buttons = Array.from(bar.current?.querySelectorAll<HTMLButtonElement>("button[data-tb]") ?? []);
    const i = buttons.indexOf(document.activeElement as HTMLButtonElement);
    if (i < 0) return;
    ev.preventDefault();
    const next =
      ev.key === "Home" ? 0 : ev.key === "End" ? buttons.length - 1 : (i + (ev.key === "ArrowRight" ? 1 : buttons.length - 1)) % buttons.length;
    buttons.forEach((b, j) => (b.tabIndex = j === next ? 0 : -1));
    buttons[next]?.focus();
  };

  return (
    // The toolbar itself takes focus only from script (tabIndex -1); Tab reaches one button, arrows move between them.
    <div className="ed-toolbar" role="toolbar" aria-label="Formatting" ref={bar} tabIndex={-1} onKeyDown={onKeyDown}>
      {ITEMS.map((item, i) => (
        <IconButton
          key={item.key}
          data-tb=""
          tabIndex={i === 0 ? 0 : -1}
          label={item.label}
          shortcut={formatShortcut(item.keys)}
          aria-keyshortcuts={ariaShortcut(item.keys)}
          aria-pressed={state.active[item.key] ?? false}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
          onClick={() => {
            editor.view.focus(); // Synchronously, so keys typed right after the click reach the editor.
            item.run(editor);
          }}
        >
          {item.icon}
        </IconButton>
      ))}
      <LinkPopover editor={editor} open={linkOpen} onOpenChange={onLinkOpenChange} active={state.link} currentHref={state.href} disabled={disabled} />
      <span className="ed-toolbar-sep" aria-hidden="true" />
      <IconButton
        data-tb=""
        tabIndex={-1}
        label="Clear formatting"
        disabled={disabled}
        onMouseDown={(e) => e.preventDefault()}
        onClick={() => {
          editor.view.focus();
          editor.chain().focus().unsetAllMarks().clearNodes().run();
        }}
      >
        <RemoveFormatting />
      </IconButton>
    </div>
  );
}

function LinkPopover({
  editor,
  open,
  onOpenChange,
  active,
  currentHref,
  disabled,
}: {
  editor: Editor;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  active: boolean;
  currentHref: string;
  disabled: boolean;
}) {
  return (
    <PopoverRoot open={open} onOpenChange={onOpenChange}>
      <PopoverTrigger asChild>
        <IconButton
          data-tb=""
          tabIndex={-1}
          label="Link"
          shortcut={formatShortcut(LINK_KEYS)}
          aria-keyshortcuts={ariaShortcut(LINK_KEYS)}
          aria-pressed={active}
          disabled={disabled}
          onMouseDown={(e) => e.preventDefault()}
        >
          <Link2 />
        </IconButton>
      </PopoverTrigger>
      <PopoverContent
        side="bottom"
        align="start"
        onCloseAutoFocus={(e) => {
          e.preventDefault();
          editor.view.focus();
        }}
      >
        {/* Mounted each time the popover opens, so it starts from the link under the cursor. Radix moves focus to its input. */}
        <LinkForm editor={editor} active={active} initialHref={currentHref} onDone={() => onOpenChange(false)} />
      </PopoverContent>
    </PopoverRoot>
  );
}

function LinkForm({ editor, active, initialHref, onDone }: { editor: Editor; active: boolean; initialHref: string; onDone: () => void }) {
  const [value, setValue] = useState(() => initialHref.replace(/^mailto:/, ""));
  const [error, setError] = useState<string>();
  const inputId = useId();
  const errorId = `${inputId}-error`;

  const apply = () => {
    const href = safeHref(value);
    if (!href) {
      setError("Enter a web address or an email address.");
      return;
    }
    editor.view.focus(); // Before the popover closes, so typing carries on in the editor.
    const { empty } = editor.state.selection;
    if (empty && !active) {
      const text = value.trim();
      // Links are inclusive while autolink is on; drop the stored mark so the next words are plain text.
      editor.chain().focus().insertContent({ type: "text", text, marks: [{ type: "link", attrs: { href } }] }).unsetMark("link").run();
    } else {
      editor.chain().focus().extendMarkRange("link").setLink({ href }).run();
    }
    onDone();
  };

  return (
    <form
      className="ed-link-form"
      onSubmit={(e) => {
        e.preventDefault();
        apply();
      }}
    >
      <label htmlFor={inputId}>Link address</label>
      <input
        id={inputId}
        className="bp-input"
        value={value}
        inputMode="url"
        autoComplete="off"
        spellCheck={false}
        placeholder="example.org or name@example.org"
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? errorId : undefined}
        onChange={(e) => {
          setValue(e.target.value);
          setError(undefined);
        }}
      />
      {error ? (
        <p id={errorId} className="ed-error" role="alert">
          {error}
        </p>
      ) : null}
      <div className="ed-link-actions">
        {active ? (
          <Button
            variant="ghost"
            size="sm"
            onClick={() => {
              editor.chain().focus().extendMarkRange("link").unsetLink().run();
              onDone();
            }}
          >
            Remove link
          </Button>
        ) : null}
        <Button variant="primary" size="sm" type="submit">
          {active ? "Update link" : "Add link"}
        </Button>
      </div>
    </form>
  );
}
