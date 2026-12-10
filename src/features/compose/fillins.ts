import type { Address, Me } from "@/api/types";
import { FILL_IN_ATTR, fillInKey, fillInPrompt, PLACEHOLDER } from "@/features/editor/clean";
import { escapeHtml } from "@/features/profile/signature";

/** The fill-ins Blueprint Mail can answer by itself. Anything missing stays a fill-in. */
export interface KnownFillIns {
  "your name"?: string;
  "your role"?: string;
  "their name"?: string;
}

const KNOWN = /\[(your name|your role|their name)\]/gi;

/**
 * Replaces the known fill-ins in a template's subject or body, ignoring case. Pass `escapeHtml` for
 * a body; a subject is plain text. Every other fill-in, such as "[organization]", is left as is.
 */
export function fillKnown(text: string, known: KnownFillIns, escape: (value: string) => string = (v) => v): string {
  return text.replace(KNOWN, (match, key: string) => {
    const value = known[key.toLowerCase() as keyof KnownFillIns];
    return value ? escape(value) : match;
  });
}

export const fillKnownHtml = (html: string, known: KnownFillIns) => fillKnown(html, known, escapeHtml);

/** Words that mark a display name as an organisation or a shared inbox, not a person. */
const NOT_A_PERSON =
  /\b(?:academy|admin|admissions|alliance|association|bank|board|careers|center|centre|church|clinic|club|co|coalition|collective|college|committee|company|contact|corp|council|department|dept|desk|events|foundation|fund|grants|group|hello|help|hiring|hospital|inc|info|initiative|institute|library|llc|ltd|museum|network|newsletter|news|nonprofit|noreply|office|org|pantry|partners|program|programs|project|school|services|shelter|society|staff|support|team|trust|university)\b/i;

/**
 * The first name in a recipient's display name, for "[their name]": the first word, when the name
 * looks like a person's. No display name, or one that reads like an organisation ("Harbor Food
 * Bank", "Grants Desk", "NASA"), gives nothing, so the fill-in stays for the sender.
 */
export function theirFirstName(to: Address | undefined): string | undefined {
  const name = to?.name?.trim().replace(/^["'“‘]+|["'”’]+$/g, "");
  if (!name || name.toLowerCase() === to?.address.toLowerCase()) return undefined;
  if (/[@\d&/()|,:;]/.test(name) || NOT_A_PERSON.test(name)) return undefined;
  const words = name.split(/\s+/);
  if (words.length > 4) return undefined;
  const first = words[0] ?? "";
  // Capitalised letters only (Ana, O’Brien, Jean-Luc); an all-caps word is an acronym.
  if (!/^\p{Lu}[\p{L}'’-]*\p{L}$/u.test(first) || first === first.toUpperCase()) return undefined;
  return first;
}

/** What the sender's profile and the first To recipient answer. */
export function knownFillIns(me: Me, to: Address | undefined): KnownFillIns {
  return {
    "your name": me.profile.name || me.name,
    "your role": me.profile.role || undefined,
    "their name": theirFirstName(to),
  };
}

/** Formatting inside a line. Any other element (a paragraph, a list item, a line break, an image) ends a line's run of text. */
const INLINE = new Set(["A", "ABBR", "B", "BIG", "CITE", "CODE", "DEL", "EM", "FONT", "I", "INS", "MARK", "Q", "S", "SMALL", "SPAN", "STRIKE", "STRONG", "SUB", "SUP", "TIME", "U"]);

/**
 * The runs of text a reader sees as one stretch: text nodes joined across inline formatting, so
 * "[<strong>organization</strong>]" reads as "[organization]". A run never crosses a paragraph,
 * line break, image or chip.
 */
function textRuns(root: Node): Text[][] {
  const runs: Text[][] = [];
  let run: Text[] = [];
  const end = () => {
    if (run.length) runs.push(run);
    run = [];
  };
  const visit = (node: Node) => {
    for (const child of Array.from(node.childNodes)) {
      if (child.nodeType === 3 /* text */) {
        run.push(child as Text);
      } else if (child.nodeType === 1 /* element */) {
        const el = child as Element;
        if (el.hasAttribute(FILL_IN_ATTR)) {
          end();
        } else if (INLINE.has(el.tagName.toUpperCase())) {
          visit(el);
        } else {
          end();
          visit(el);
          end();
        }
      }
    }
  };
  visit(root);
  end();
  return runs;
}

/** Each "[...]" in a run, with where it starts and ends among the run's text nodes. */
function placeholdersIn(run: Text[]): { prompt: string; start: [Text, number]; end: [Text, number] }[] {
  const text = run.map((t) => t.data).join("");
  if (!text.includes("[")) return [];
  const at = (i: number, closing: boolean): [Text, number] => {
    let offset = 0;
    for (const t of run) {
      const len = t.data.length;
      if (i < offset + len || (closing && i === offset + len)) return [t, i - offset];
      offset += len;
    }
    const last = run.at(-1)!;
    return [last, last.data.length];
  };
  return Array.from(text.matchAll(new RegExp(PLACEHOLDER.source, "g")), (m) => ({
    prompt: fillInPrompt(m[0]),
    start: at(m.index, false),
    end: at(m.index + m[0].length, true),
  }));
}

/** Formatting left with nothing in it once a fill-in moved out of it. */
function pruneEmpty(root: Element): void {
  for (const el of Array.from(root.querySelectorAll("*")).toReversed()) {
    if (INLINE.has(el.tagName.toUpperCase()) && !el.hasAttribute(FILL_IN_ATTR) && !el.textContent && !el.querySelector("img, br")) el.remove();
  }
}

function parse(html: string): Document {
  return new DOMParser().parseFromString(html, "text/html");
}

/**
 * Turns each "[...]" left in a template's HTML into a fill-in the editor shows as a chip, even when
 * formatting runs through it ("For [<strong>organization</strong>]"). The chip takes the place of the
 * opening bracket; formatting left empty is dropped. Only templates go through this: square brackets
 * the member types stay ordinary text.
 */
export function toFillIns(html: string): string {
  if (!html.includes("[")) return html;
  const doc = parse(html);
  for (const run of textRuns(doc.body)) {
    // Last first, so the positions of the earlier ones still hold.
    for (const p of placeholdersIn(run).toReversed()) {
      if (!p.prompt) continue;
      const span = doc.createElement("span");
      span.setAttribute(FILL_IN_ATTR, p.prompt);
      span.textContent = `[${p.prompt}]`;
      const [first, from] = p.start;
      const [last, to] = p.end;
      if (first === last) {
        const rest = first.splitText(from);
        rest.data = rest.data.slice(to - from);
        rest.before(span);
      } else {
        for (const t of run.slice(run.indexOf(first) + 1, run.indexOf(last))) t.data = "";
        first.data = first.data.slice(0, from);
        last.data = last.data.slice(to);
        first.after(span);
      }
    }
  }
  pruneEmpty(doc.body);
  return doc.body.innerHTML;
}

function fillInSpans(doc: Document): Element[] {
  return Array.from(doc.querySelectorAll(`span[${FILL_IN_ATTR}]`));
}

/** The names of the chips in the editor's HTML, in order. */
export function fillInNames(html: string): string[] {
  if (!html.includes(FILL_IN_ATTR)) return [];
  return fillInSpans(parse(html)).map((span) => span.getAttribute(FILL_IN_ATTR) ?? "");
}

/** How many fill-ins are still unfilled in the editor's HTML. */
export function countFillIns(html: string): number {
  if (!html.includes(FILL_IN_ATTR)) return 0;
  return fillInSpans(parse(html)).length;
}

/**
 * How many of a template's own fill-ins are in the HTML as plain text rather than chips: pasted
 * back in, say. `names` are the fill-ins the draft's templates brought; other brackets don't count.
 */
export function placeholdersLeft(html: string, names: readonly string[]): number {
  if (!names.length || !html.includes("[")) return 0;
  const wanted = new Set(names.map(fillInKey));
  let left = 0;
  for (const run of textRuns(parse(html).body)) {
    for (const p of placeholdersIn(run)) if (wanted.has(fillInKey(p.prompt))) left++;
  }
  return left;
}

/** Unfilled fill-ins back to "[...]" text, for saving an email as a template. */
export function fillInsToText(html: string): string {
  if (!html.includes(FILL_IN_ATTR)) return html;
  const doc = parse(html);
  for (const span of fillInSpans(doc)) span.replaceWith(`[${span.getAttribute(FILL_IN_ATTR) ?? ""}]`);
  return doc.body.innerHTML;
}

/** Thrown instead of sending a body that still has fill-ins: the server never receives one. */
export class UnfilledFillIns extends Error {
  constructor(readonly count: number) {
    super(`${count} fill-in${count === 1 ? "" : "s"} left`);
    this.name = "UnfilledFillIns";
  }
}

/**
 * The body as it is sent. Refuses, by throwing UnfilledFillIns, while any chip is left, or any of
 * the template fill-ins in `names` is there as plain text, however it is formatted.
 */
export function bodyForSend(html: string, names: readonly string[] = []): string {
  const left = countFillIns(html) + placeholdersLeft(html, names);
  if (left) throw new UnfilledFillIns(left);
  return html;
}

/** A template subject in pieces: plain text, and fill-ins shown as chips. */
export type SubjectPart = { text: string } | { fillIn: string };

/**
 * Splits a subject at its "[...]" fill-ins. A subject without any gives one text part. With `only`,
 * just those fill-ins (a template's own) split off; other brackets stay text.
 */
export function splitFillIns(subject: string, only?: readonly string[]): SubjectPart[] {
  const wanted = only ? new Set(only.map(fillInKey)) : undefined;
  const parts: SubjectPart[] = [];
  let at = 0;
  for (const m of subject.matchAll(new RegExp(PLACEHOLDER.source, "g"))) {
    const prompt = fillInPrompt(m[0]);
    if (!prompt || (wanted && !wanted.has(fillInKey(prompt)))) continue;
    if (m.index > at) parts.push({ text: subject.slice(at, m.index) });
    parts.push({ fillIn: prompt });
    at = m.index + m[0].length;
  }
  if (at < subject.length) parts.push({ text: subject.slice(at) });
  return parts;
}

/** The fill-ins in a subject's parts. */
export function subjectFillIns(parts: readonly SubjectPart[] | undefined): string[] {
  return (parts ?? []).flatMap((p) => ("fillIn" in p ? [p.fillIn] : []));
}

/** Fill-in names without repeats (as fillInKey compares them), in first-seen order. */
export function uniqueFillIns(names: Iterable<string>): string[] {
  const seen = new Map<string, string>();
  for (const name of names) if (name.trim() && !seen.has(fillInKey(name))) seen.set(fillInKey(name), name.trim());
  return [...seen.values()];
}

/** The subject as text once every fill-in in it is filled; undefined while any is left. */
export function joinSubject(parts: SubjectPart[]): string | undefined {
  return parts.every((p) => "text" in p) ? parts.map((p) => ("text" in p ? p.text : "")).join("") : undefined;
}

export const BOOKING_LINK_MAX = 300;

/**
 * A booking link as the mail API accepts it: an absolute https URL with a host, no user name or
 * password, no spaces or control characters, up to 300 characters. Something typed without a
 * scheme ("cal.example.com/ana") gets https:// in front. Returns the link, or a problem to show.
 */
export function checkLink(value: string): { link: string } | { problem: string } {
  const typed = value.trim();
  if (!typed) return { problem: "Type or paste a link." };
  if (/^http:\/\//i.test(typed)) return { problem: "Use a link that starts with https://." };
  const link = /^[a-z][a-z\d+.-]*:/i.test(typed) ? typed : `https://${typed}`;
  const problem = "That isn’t a full link. Paste one that starts with https://.";
  if ([...link].length > BOOKING_LINK_MAX) return { problem: "That link is too long. Use one under 300 characters." };
  if (!/^https:\/\/[^/]/i.test(link) || /[\s\p{C}]/u.test(link)) return { problem };
  try {
    const url = new URL(link);
    if (url.protocol !== "https:" || !url.hostname.includes(".") || url.username || url.password) return { problem };
  } catch {
    return { problem };
  }
  return { link };
}
