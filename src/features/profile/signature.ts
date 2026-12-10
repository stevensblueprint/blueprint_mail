/**
 * The Blueprint signature a member gets when they finish the welcome card: name, role, the blue
 * wordmark as the organisation line, and the website.
 *
 * Email clients ignore stylesheets and CSS variables, so the markup is a table with inline styles
 * and literal colours, and every tag, attribute and style in it is one the mail API keeps
 * (lambda/mail-function/src/mime/compose.ts). The wordmark is linked by absolute https URL from this
 * app's own origin (public/brand/), because recipients load it from their mail client. Its alt
 * text carries the wordmark's size, weight and colour, so a client that blocks images shows
 * "Stevens Blueprint" in its place.
 */

export const BLUEPRINT_SITE = "https://sitblueprint.com/";
/** Brand blue for email markup only; the app itself uses design tokens. */
const EMAIL_BLUE = "#0068cc";
const LINK = `color:${EMAIL_BLUE};text-decoration:none`;
const TABLE = "border-collapse:collapse;margin-top:16px";
const TEXT = "font-size:14px;line-height:20px";
const WORDMARK = { path: "/brand/wordmark-blue@3x.png", width: 94, height: 19 };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
}

/**
 * Where recipients load the wordmark from: this app's origin, when it is served over https (the
 * mail API drops any other image). On a plain-http development server there is none, and the
 * signature names Stevens Blueprint in text instead.
 */
export function brandOrigin(location: Pick<Location, "protocol" | "origin"> = window.location): string | undefined {
  return location.protocol === "https:" ? location.origin : undefined;
}

/**
 * The signature's HTML. `name` and `role` are plain text and are escaped here. `origin` is where the
 * wordmark is loaded from (usually `brandOrigin()`); undefined writes the organisation as text.
 */
export function blueprintSignature({ name, role }: { name: string; role: string }, origin: string | undefined): string {
  const org = origin
    ? `<img src="${escapeHtml(origin + WORDMARK.path)}" width="${WORDMARK.width}" height="${WORDMARK.height}" alt="Stevens Blueprint" style="display:block;border:0;width:${WORDMARK.width}px;height:${WORDMARK.height}px;${TEXT};font-weight:600;color:${EMAIL_BLUE}">`
    : `<span style="${TEXT};font-weight:600;color:${EMAIL_BLUE}">Stevens Blueprint</span>`;
  return [
    `<table cellpadding="0" cellspacing="0" border="0" style="${TABLE}">`,
    `<tr><td style="${TEXT}"><strong style="font-weight:600">${escapeHtml(name)}</strong><br>${escapeHtml(role)}</td></tr>`,
    `<tr><td style="padding:10px 0 6px"><a href="${BLUEPRINT_SITE}" style="${LINK}">${org}</a></td></tr>`,
    `<tr><td style="${TEXT}"><a href="${BLUEPRINT_SITE}" style="${LINK}">sitblueprint.com</a></td></tr>`,
    `</table>`,
  ].join("");
}

/** The name the signature is saved under in Settings, Signatures. */
export const SIGNATURE_NAME = "Blueprint signature";

/** Child nodes that matter: elements, and text that isn't only whitespace. */
const parts = (el: Element) => [...el.childNodes].filter((n) => n.nodeType === Node.ELEMENT_NODE || (n.nodeType === Node.TEXT_NODE && (n.textContent ?? "").trim() !== ""));
const isTag = (n: Node | undefined, tag: string): n is Element => n?.nodeType === Node.ELEMENT_NODE && (n as Element).tagName === tag.toUpperCase();
const onlyChild = (el: Element | undefined, tag: string) => {
  const kids = el ? parts(el) : [];
  return kids.length === 1 && isTag(kids[0], tag) ? kids[0] : undefined;
};
const siteLink = (a: Element | undefined): a is Element => a?.getAttribute("href") === BLUEPRINT_SITE;

/**
 * The role in `html` when it is the Blueprint signature for `name`, unedited: the same three rows as
 * `blueprintSignature` builds, with only the role differing. The mail API rewrites markup (`<br />`,
 * `rel`, entities), so tags, text and the two links are checked rather than the exact HTML. Any other
 * signature, including one changed by hand, gives undefined, so it is never replaced.
 */
export function blueprintSignatureRole(html: string, name: string): string | undefined {
  if (!name.trim()) return undefined;
  const body = new DOMParser().parseFromString(html, "text/html").body;
  const table = onlyChild(body, "table");
  const rows = table ? [...table.querySelectorAll(":scope > tbody > tr, :scope > tr")] : [];
  if (rows.length !== 3) return undefined;
  const [first, second, third] = rows.map((r) => onlyChild(r, "td"));

  const line = first ? parts(first) : [];
  const [strong, br, role] = line;
  if (line.length !== 3 || !isTag(strong, "strong") || !isTag(br, "br") || role?.nodeType !== Node.TEXT_NODE) return undefined;
  if (parts(strong).length !== 1 || strong.textContent !== name) return undefined;
  const text = (role.textContent ?? "").replace(/\s+/g, " ").trim();

  const org = onlyChild(second, "a");
  const mark = org ? parts(org) : [];
  const wordmark =
    mark.length === 1 &&
    ((isTag(mark[0], "img") && mark[0].getAttribute("alt") === "Stevens Blueprint" && (mark[0].getAttribute("src") ?? "").endsWith(WORDMARK.path)) ||
      (isTag(mark[0], "span") && mark[0].textContent === "Stevens Blueprint"));

  const site = onlyChild(third, "a");
  const siteText = site && parts(site).length === 1 && site.textContent === "sitblueprint.com";
  return text && siteLink(org) && wordmark && siteLink(site) && siteText ? text : undefined;
}
