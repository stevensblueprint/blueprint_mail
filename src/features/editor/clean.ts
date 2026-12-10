/**
 * Cleans HTML down to the formatting the editor offers, which is a subset of what the mail API keeps
 * (blueprint_infra_cdk/lambda/mail-function/src/mime/compose.ts). Used for pasted HTML (Gmail, Google
 * Docs, Word) and before rendering stored signature or template HTML as a preview.
 *
 * Kept: paragraphs, line breaks, headings 1 to 3, bold, italic, underline, strikethrough, links
 * (http, https, mailto, tel), bulleted and numbered lists, quotes, rules, and images from https or
 * data URLs. Bold, italic, underline and strikethrough written as inline styles become tags.
 * Everything else is unwrapped (its text stays) or, for scripts, styles and Office markup, removed.
 *
 * `cleanSignatureHtml` also keeps what an email signature is laid out with: tables, spans, a few
 * table attributes, and inline styles limited to text, size, spacing and border properties.
 */

const KEEP = new Set(["P", "BR", "STRONG", "EM", "U", "S", "A", "UL", "OL", "LI", "BLOCKQUOTE", "H1", "H2", "H3", "HR", "IMG"]);
const RENAME: Record<string, string> = { B: "STRONG", I: "EM", STRIKE: "S", DEL: "S", INS: "U", H4: "H3", H5: "H3", H6: "H3" };
/** Removed together with their content. */
const DROP = new Set([
  "SCRIPT", "STYLE", "META", "LINK", "TITLE", "HEAD", "XML", "TEMPLATE", "IFRAME", "OBJECT", "EMBED", "SVG", "MATH",
  "NOSCRIPT", "INPUT", "BUTTON", "SELECT", "TEXTAREA", "CANVAS", "VIDEO", "AUDIO", "O:P",
]);
/** Extra tags `cleanSignatureHtml` keeps. */
const LAYOUT_KEEP = new Set(["TABLE", "TBODY", "THEAD", "TR", "TD", "TH", "SPAN"]);
/** Inline style properties `cleanSignatureHtml` keeps (a subset of what the mail API keeps). */
const LAYOUT_STYLE = /^(color|background-color|font-family|font-size|font-style|font-weight|line-height|letter-spacing|text-align|text-decoration|text-transform|vertical-align|white-space|display|width|height|max-width|min-width|(margin|padding|border)(-(top|right|bottom|left))?(-(width|style|color))?|border-collapse|border-spacing|border-radius)$/;
/** No functions (url(), expression(), var()), no escapes, no comments: plain keywords, numbers, colours, quoted font names. */
const LAYOUT_STYLE_VALUE = /^[#\w\s.,%'"-]{1,200}$/;
const BLOCKS = new Set(["P", "DIV", "UL", "OL", "LI", "BLOCKQUOTE", "H1", "H2", "H3", "H4", "H5", "H6", "HR", "TABLE", "PRE", "SECTION", "ARTICLE"]);
const IMAGE_SRC = /^(https:\/\/|data:image\/(png|jpe?g|gif|webp);base64,)/i;
const LINK_SCHEME = /^(https?:|mailto:|tel:)/i;

/** A fill-in a template leaves for the sender, such as "[their name]". */
export const PLACEHOLDER = /\[[^[\]\n]{1,80}\]/;

/**
 * Marks an unfilled template fill-in (`<span data-fill-in="their organization">`), which the editor
 * shows as a chip. Kept by the cleaner, so a draft keeps its chips; the composer won't send one.
 */
export const FILL_IN_ATTR = "data-fill-in";

/** A fill-in's name as typed in brackets, tidied: inner spaces collapsed, ends trimmed. */
export function fillInPrompt(bracketed: string): string {
  return bracketed.slice(1, -1).replace(/\s+/g, " ").trim();
}

/** Compares fill-in names: "[ Organization ]" and "[organization]" are the same fill-in. */
export function fillInKey(name: string): string {
  return name.replace(/\s+/g, " ").trim().toLowerCase();
}

/** Returns a safe link target for what someone typed, or undefined when it is not a usable link. */
export function safeHref(input: string): string | undefined {
  const value = input.trim();
  if (!value || /\s/.test(value)) return undefined;
  if (LINK_SCHEME.test(value)) {
    if (/^https?:/i.test(value)) {
      try {
        const url = new URL(value);
        return url.hostname.includes(".") || url.hostname === "localhost" ? url.href : undefined;
      } catch {
        return undefined;
      }
    }
    return value.length > 7 ? value : undefined;
  }
  if (/^[^@\s/]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/.test(value)) return `mailto:${value}`;
  if (/^[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+(:\d+)?([/?#].*)?$/.test(value)) return safeHref(`https://${value}`);
  return undefined;
}

function styleOf(el: Element): string {
  return (el.getAttribute("style") ?? "").toLowerCase().replace(/\s+/g, "");
}

/** Formatting carried by inline styles, as tags to wrap the content in. */
function styleMarks(el: Element): string[] {
  // Leading ";" so "mso-bidi-font-weight" does not read as "font-weight".
  const s = `;${styleOf(el)}`;
  if (s === ";") return [];
  const marks: string[] = [];
  const weight = /;font-weight:(\w+)/.exec(s)?.[1];
  if (weight && (weight === "bold" || weight === "bolder" || Number(weight) >= 600)) marks.push("STRONG");
  if (/;font-style:italic/.test(s)) marks.push("EM");
  const deco = /;text-decoration(?:-line)?:([^;]+)/.exec(s)?.[1] ?? "";
  if (deco.includes("underline")) marks.push("U");
  if (deco.includes("line-through")) marks.push("S");
  return marks;
}

function unwrap(el: Element): void {
  el.replaceWith(...Array.from(el.childNodes));
}

function hasBlockChild(el: Element): boolean {
  return Array.from(el.children).some((c) => BLOCKS.has(c.tagName.toUpperCase()));
}

function cleanNode(node: Node, doc: Document, layout = false): void {
  const keep = (tag: string) => KEEP.has(tag) || (layout && LAYOUT_KEEP.has(tag));
  for (const child of Array.from(node.childNodes)) {
    if (child.nodeType === 8 /* comment */ || child.nodeType === 7 /* processing instruction */) {
      child.remove();
      continue;
    }
    if (child.nodeType !== 1 /* element */) continue;
    const el = child as Element;
    let tag = el.tagName.toUpperCase();

    if (DROP.has(tag) || tag.includes(":") || /mso-list:ignore/.test(styleOf(el))) {
      el.remove();
      continue;
    }

    if (tag === "SPAN" && el.hasAttribute(FILL_IN_ATTR)) {
      const prompt = (el.getAttribute(FILL_IN_ATTR) ?? "").replace(/[[\]\n]/g, "").trim().slice(0, 80);
      const chip = doc.createElement("span");
      chip.setAttribute(FILL_IN_ATTR, prompt);
      chip.textContent = `[${prompt}]`;
      if (prompt) el.replaceWith(chip);
      else el.remove();
      continue;
    }

    // Children first, so unwrapping below moves already-clean nodes.
    cleanNode(el, doc, layout);

    // Google Docs wraps a whole paste in <b style="font-weight:normal">; that is not bold.
    if (tag === "B" && /(^|;)font-weight:(normal|400)/.test(styleOf(el))) {
      unwrap(el);
      continue;
    }
    if (tag === "DIV") {
      if (hasBlockChild(el)) {
        unwrap(el);
        continue;
      }
      tag = "P";
    }
    const target = RENAME[tag] ?? tag;
    const marks = keep(target) && (layout || (target !== "A" && target !== "IMG")) ? [] : styleMarks(el);

    if (!keep(target)) {
      if (marks.length) {
        const wrapper = wrapIn(doc, marks, Array.from(el.childNodes));
        el.replaceWith(wrapper);
      } else {
        unwrap(el);
      }
      continue;
    }

    let out: Element = el;
    if (target !== tag || el.tagName.toUpperCase() !== target) {
      out = doc.createElement(target.toLowerCase());
      out.append(...Array.from(el.childNodes));
      copyAllowedAttributes(el, out, layout);
      el.replaceWith(out);
    } else {
      stripAttributes(out, layout);
    }

    if (target === "A") {
      const href = safeHref(out.getAttribute("href") ?? "");
      if (!href) {
        unwrap(out);
        continue;
      }
      out.setAttribute("href", href);
    }
    if (target === "IMG" && !IMAGE_SRC.test(out.getAttribute("src") ?? "")) {
      out.remove();
    }
  }
}

function wrapIn(doc: Document, marks: string[], children: Node[]): Element {
  const outer = doc.createElement(marks[0]!.toLowerCase());
  let inner = outer;
  for (const m of marks.slice(1)) {
    const next = doc.createElement(m.toLowerCase());
    inner.append(next);
    inner = next;
  }
  inner.append(...children);
  return outer;
}

const ATTRS: Record<string, string[]> = { A: ["href"], IMG: ["src", "alt", "width", "height"] };
const LAYOUT_ATTRS: Record<string, string[]> = {
  TABLE: ["width", "align", "cellpadding", "cellspacing", "border"],
  TD: ["colspan", "rowspan", "align", "valign", "width"],
  TH: ["colspan", "rowspan", "align", "valign", "width"],
};

function allowedAttributes(tag: string, layout: boolean): string[] {
  const base = ATTRS[tag] ?? [];
  return layout ? [...base, ...(LAYOUT_ATTRS[tag] ?? []), "style"] : base;
}

/** The declarations of a style attribute that `cleanSignatureHtml` keeps, or "" for none. */
function layoutStyle(value: string): string {
  return value
    .split(";")
    .map((d) => {
      const i = d.indexOf(":");
      if (i < 0) return "";
      const prop = d.slice(0, i).trim().toLowerCase();
      const v = d.slice(i + 1).trim();
      return LAYOUT_STYLE.test(prop) && LAYOUT_STYLE_VALUE.test(v) ? `${prop}:${v}` : "";
    })
    .filter(Boolean)
    .join(";");
}

function setAttribute(el: Element, name: string, value: string): void {
  if (name !== "style") return el.setAttribute(name, value);
  const style = layoutStyle(value);
  if (style) el.setAttribute("style", style);
  else el.removeAttribute("style");
}

function stripAttributes(el: Element, layout: boolean): void {
  const allowed = allowedAttributes(el.tagName.toUpperCase(), layout);
  for (const attr of Array.from(el.attributes)) {
    const name = attr.name.toLowerCase();
    if (!allowed.includes(name)) el.removeAttribute(attr.name);
    else if (name === "style") setAttribute(el, name, attr.value);
  }
}

function copyAllowedAttributes(from: Element, to: Element, layout: boolean): void {
  for (const name of allowedAttributes(to.tagName.toUpperCase(), layout)) {
    const v = from.getAttribute(name);
    if (v !== null) setAttribute(to, name, v);
  }
}

/** Cleans an HTML fragment to the editor's allow-list. Needs a DOM (browser, or happy-dom in tests). */
export function cleanHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, "text/html");
  // Word and Gmail put <style>, <meta> and comments in <head>; only the body matters.
  cleanNode(doc.body, doc);
  return doc.body.innerHTML.trim();
}

/**
 * Cleans a signature for showing and sending: the editor's allow-list plus table layout and simple
 * inline styles, so a signature made in Mail (see features/profile/signature.ts) keeps its shape.
 */
export function cleanSignatureHtml(html: string): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${html}</body></html>`, "text/html");
  cleanNode(doc.body, doc, true);
  return doc.body.innerHTML.trim();
}

/**
 * A signature cleaned for sending, with its links turned into spans (same styles, plus `linkClass`)
 * for showing in the app, where they would only be extra tab stops.
 */
export function previewSignatureHtml(html: string, linkClass: string): string {
  const doc = new DOMParser().parseFromString(`<!doctype html><html><body>${cleanSignatureHtml(html)}</body></html>`, "text/html");
  for (const a of Array.from(doc.body.querySelectorAll("a"))) {
    const span = doc.createElement("span");
    span.className = linkClass;
    const style = a.getAttribute("style");
    if (style) span.setAttribute("style", style);
    span.append(...Array.from(a.childNodes));
    a.replaceWith(span);
  }
  return doc.body.innerHTML;
}

/** Empty paragraphs at the end of a body: lines left by pressing Enter after the last one. */
const TRAILING_EMPTY_PARAGRAPHS = /(?:\s*<p>\s*(?:<br\s*\/?>)?\s*<\/p>)+\s*$/i;

/**
 * A message body with its signature below it, one paragraph gap (16px) under the last line. A
 * signature that sets its own top margin, as the Blueprint signature does, keeps that instead of
 * getting a second one.
 */
export function appendSignature(body: string, signatureHtml: string): string {
  if (!signatureHtml) return body;
  const first = new DOMParser().parseFromString(signatureHtml, "text/html").body.firstElementChild as HTMLElement | null;
  const ownMargin = Boolean(first?.style.marginTop);
  const trimmed = body.replace(TRAILING_EMPTY_PARAGRAPHS, "");
  return ownMargin ? `${trimmed}${signatureHtml}` : `${trimmed}<div style="margin-top:16px">${signatureHtml}</div>`;
}

/** True when the HTML shows no text and no image, i.e. sending it would be an empty message. */
export function isBlankHtml(html: string): boolean {
  const doc = new DOMParser().parseFromString(html, "text/html");
  return !(doc.body.textContent ?? "").replace(/ /g, " ").trim() && !doc.body.querySelector("img");
}
