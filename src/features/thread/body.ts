/**
 * Prepares a message body for display: splits off quoted history so readers can reveal it
 * separately, and highlights search hits. The API marks quoted history with data-quoted: "true" on
 * a quote (Gmail, Apple Mail, Yahoo, Proton), "rest" on Outlook's From/Sent header, which starts
 * history that runs to the end of the message. Forwarded messages are shown in place, and a body
 * is never folded down to nothing. Pure DOM work on a detached document; nothing here runs the
 * email's content.
 */
import { isAttribution } from "./attributions";

export interface PreparedHtml {
  main: string;
  quoted?: string;
}

const MARK_STYLE = "background:#fff0a8;color:inherit;border-radius:2px;padding:0 1px";
const FORWARD_HEADER = /^\s*(?:-{5,}\s*Forwarded message\s*-{5,}|Begin forwarded message:)/i;

export function prepareHtml(html: string, query?: string): PreparedHtml {
  const doc = new DOMParser().parseFromString(html, "text/html");
  const folded = quotedHistory(doc.body);
  let quoted: string | undefined;
  if (folded.length) {
    const holder = doc.createElement("div");
    for (const el of folded) holder.appendChild(el); // moves it out of the main body
    trimTrailingBreaks(doc.body);
    if (hasContent(doc.body)) {
      if (query) markText(holder, query);
      quoted = holder.innerHTML;
    } else {
      const whole = new DOMParser().parseFromString(html, "text/html").body;
      if (query) markText(whole, query);
      return { main: whole.innerHTML };
    }
  }
  if (query) markText(doc.body, query);
  return { main: doc.body.innerHTML, quoted };
}

/** A forwarded message: its marked block opens with a forwarded-message header. */
function isForward(el: Element): boolean {
  return FORWARD_HEADER.test(el.textContent ?? "");
}

/** The nodes to fold, outermost only, in document order. Nothing inside a forwarded message folds. */
function quotedHistory(body: HTMLElement): Node[] {
  const forwards = [...body.querySelectorAll('[data-quoted="true"]')].filter(isForward);
  const inForward = (el: Element) => forwards.some((f) => f.contains(el));
  const quotes = [...body.querySelectorAll('[data-quoted="true"]')].filter((el) => !inForward(el));
  const outer = quotes.filter((el) => !quotes.some((q) => q !== el && q.contains(el)));
  const rest = [...body.querySelectorAll('[data-quoted="rest"]')].find((el) => !inForward(el) && !outer.some((q) => q.contains(el)));
  const tail = rest ? fromHereToEnd(rest, body) : [];
  const nodes = [...outer.filter((el) => !tail.some((t) => t.contains(el))), ...tail];
  return nodes.toSorted((a, b) => (a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING ? -1 : 1));
}

/**
 * Outlook's header and everything after it, at every level up to the body, with the rule and empty
 * blocks Outlook puts right before the header.
 */
function fromHereToEnd(start: Element, body: HTMLElement): Node[] {
  const out: Node[] = [];
  for (let before = start.previousSibling; before && isSeparator(before); before = before.previousSibling) out.unshift(before);
  out.push(start);
  for (let node: Node | null = start; node && node !== body; node = node.parentNode) {
    for (let next = node.nextSibling; next; next = next.nextSibling) out.push(next);
  }
  return out;
}

function isSeparator(node: Node): boolean {
  if (node.nodeType === Node.TEXT_NODE) return !node.textContent?.trim();
  return node instanceof Element && (node.tagName === "HR" || node.tagName === "BR" || !hasContent(node));
}

function hasContent(el: Element): boolean {
  return Boolean(el.textContent?.trim()) || el.querySelector("img, table") !== null;
}

/** English also folds the short form, "Pat Lee wrote:". */
const SHORT_ATTRIBUTION = /wrote:\s*$/;

/**
 * Plain-text bodies: the reply attribution ("On …, … wrote:" or its equivalent in another language,
 * which Gmail wraps over up to three lines) and the "> " block after it are quoted history.
 */
export function prepareText(text: string): { main: string; quoted?: string } {
  const lines = text.split(/\r?\n/);
  let start = lines.findIndex((l) => l.startsWith(">"));
  if (start === -1) return { main: text };
  const tail = lines.slice(start);
  if (!tail.every((l) => l.startsWith(">") || l.trim() === "" || SHORT_ATTRIBUTION.test(l) || isAttribution([l]))) return { main: text };
  // Back over blank lines to the attribution: the fewest lines above the quote that make a whole one.
  let above = start;
  while (above > 0 && !lines[above - 1]!.trim()) above--;
  for (let first = above - 1; first >= Math.max(0, above - 3) && lines[first]!.trim(); first--) {
    if (isAttribution(lines.slice(first, above))) {
      start = first;
      break;
    }
  }
  if (start > above - 1 && above > 0 && SHORT_ATTRIBUTION.test(lines[above - 1]!)) start = above - 1;
  if (start === 0) return { main: text };
  return { main: lines.slice(0, start).join("\n").trimEnd(), quoted: lines.slice(start).join("\n") };
}

function trimTrailingBreaks(body: HTMLElement): void {
  let last = body.lastChild;
  while (last && ((last.nodeType === 3 && !last.textContent?.trim()) || (last as Element).tagName === "BR")) {
    const prev = last.previousSibling;
    last.remove();
    last = prev;
  }
}

function markText(root: Element, query: string): void {
  const needle = query.trim().toLowerCase();
  if (!needle) return;
  const doc = root.ownerDocument;
  const walker = doc.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  const hits: Text[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) {
    if ((n.textContent ?? "").toLowerCase().includes(needle)) hits.push(n as Text);
  }
  for (const node of hits) {
    const text = node.textContent ?? "";
    const lower = text.toLowerCase();
    const frag = doc.createDocumentFragment();
    let from = 0;
    for (let at = lower.indexOf(needle); at !== -1; at = lower.indexOf(needle, from)) {
      if (at > from) frag.append(text.slice(from, at));
      const mark = doc.createElement("mark");
      mark.setAttribute("style", MARK_STYLE);
      mark.textContent = text.slice(at, at + needle.length);
      frag.append(mark);
      from = at + needle.length;
    }
    frag.append(text.slice(from));
    node.replaceWith(frag);
  }
}

/**
 * The iframe document. The CSP allows inline mail styling, data: images and, given `brandOrigin`,
 * images from this app's own /brand/ folder (the signature wordmark in mail the team sent), so the
 * message can't load anything from elsewhere, run scripts or submit forms. The mail service has
 * already sanitized the HTML and removed every other remote resource before it gets here.
 */
export function frameDocument(bodyHtml: string, brandOrigin?: string): string {
  const images = brandOrigin ? `data: ${brandOrigin}/brand/` : "data:";
  return `<!doctype html><html><head><meta charset="utf-8">
<meta http-equiv="Content-Security-Policy" content="default-src 'none'; img-src ${images}; style-src 'unsafe-inline'; form-action 'none'">
<base target="_blank">
<style>
  html,body{margin:0;padding:0;background:transparent}
  body{font:15px/1.55 Inter,ui-sans-serif,system-ui,-apple-system,"Segoe UI",sans-serif;color:#202329;overflow-wrap:anywhere}
  img{max-width:100%;height:auto}
  table{max-width:100%}
  a{color:#0068cc}
  blockquote{margin:0 0 0 .8ex;border-left:1px solid #d5dbe2;padding-left:1ex;color:#4b525c}
  p{margin:0 0 .75em}
  pre{white-space:pre-wrap}
</style></head><body>${bodyHtml}</body></html>`;
}
