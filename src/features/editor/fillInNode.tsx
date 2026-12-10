import { Plugin, PluginKey } from "@tiptap/pm/state";
import { Decoration, DecorationSet } from "@tiptap/pm/view";
import { Node, NodeViewWrapper, ReactNodeViewRenderer, type Editor, type ReactNodeViewProps } from "@tiptap/react";
import { FILL_IN_ATTR } from "./clean";
import { FillInChip, type FillInKind } from "./FillInChip";

/** Briefly marks text that just replaced a chip, so it settles in rather than appearing. */
const settleKey = new PluginKey<DecorationSet>("fillInSettle");
const SETTLE_MS = 160;

const settlePlugin = new Plugin<DecorationSet>({
  key: settleKey,
  state: {
    init: () => DecorationSet.empty,
    apply(tr, set) {
      const meta = tr.getMeta(settleKey) as { from: number; to: number } | "clear" | undefined;
      if (meta === "clear") return DecorationSet.empty;
      if (meta) return DecorationSet.create(tr.doc, [Decoration.inline(meta.from, meta.to, { class: "fi-settle" })]);
      return set.map(tr.mapping, tr.doc);
    },
  },
  props: { decorations: (state) => settleKey.getState(state) },
});

function FillInView({ node, editor, getPos }: ReactNodeViewProps) {
  const prompt = String(node.attrs.prompt ?? "");
  const range = () => {
    const pos = getPos();
    return typeof pos === "number" ? { from: pos, to: pos + node.nodeSize } : undefined;
  };
  const commit = (value: string, kind: FillInKind) => {
    const r = range();
    if (!r) return;
    const marks = kind === "link" ? [{ type: "link", attrs: { href: value } }] : undefined;
    editor
      .chain()
      .insertContentAt(r, { type: "text", text: value, ...(marks ? { marks } : {}) })
      .setMeta(settleKey, { from: r.from, to: r.from + value.length })
      .run();
    window.setTimeout(() => {
      if (!editor.isDestroyed) editor.view.dispatch(editor.state.tr.setMeta(settleKey, "clear").setMeta("addToHistory", false));
    }, SETTLE_MS);
  };
  const remove = () => {
    const r = range();
    if (r) editor.chain().focus().deleteRange(r).run();
  };
  return (
    <NodeViewWrapper as="span" className="fi-wrap" contentEditable={false}>
      <FillInChip prompt={prompt} onCommit={commit} onRemove={remove} onLast={() => editor.commands.focus()} />
    </NodeViewWrapper>
  );
}

/**
 * An unfilled template fill-in: an inline atom shown as a chip (FillInChip). In HTML it is
 * `<span data-fill-in="their organization">[their organization]</span>`, so a draft keeps it;
 * as plain text (copying) it is "[their organization]". Filling it in replaces the node with text.
 */
export const FillIn = Node.create({
  name: "fillIn",
  group: "inline",
  inline: true,
  atom: true,
  selectable: false,
  draggable: false,
  addAttributes() {
    return {
      prompt: {
        default: "",
        parseHTML: (el) => el.getAttribute(FILL_IN_ATTR) ?? "",
        renderHTML: (attrs) => ({ [FILL_IN_ATTR]: attrs.prompt as string }),
      },
    };
  },
  parseHTML() {
    return [{ tag: `span[${FILL_IN_ATTR}]` }];
  },
  renderHTML({ HTMLAttributes, node }) {
    return ["span", HTMLAttributes, `[${String(node.attrs.prompt)}]`];
  },
  renderText({ node }) {
    return `[${String(node.attrs.prompt)}]`;
  },
  addNodeView() {
    return ReactNodeViewRenderer(FillInView, { as: "span", className: "fi-host" });
  },
  addProseMirrorPlugins() {
    return [settlePlugin];
  },
});

/** Positions of the unfilled fill-ins, in document order. */
export function fillInPositions(editor: Editor, from = 0): number[] {
  const found: number[] = [];
  editor.state.doc.descendants((n, pos) => {
    if (n.type.name === "fillIn" && pos >= from) found.push(pos);
  });
  return found;
}

/** Focuses the chip at `pos` once it has rendered (a few frames at most). */
export function focusFillInAt(editor: Editor, pos: number, tries = 4): void {
  const input = (editor.view.nodeDOM(pos) as HTMLElement | null)?.querySelector("input");
  if (input) input.focus();
  else if (tries > 0) requestAnimationFrame(() => focusFillInAt(editor, pos, tries - 1));
}
