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

const textOf = (html: string) =>
  (new DOMParser().parseFromString(html, "text/html").body.textContent ?? "").replace(/\s+/g, " ").trim();

/**
 * The role in `html` when it is the Blueprint signature for `name` with its text unedited, as saved
 * (the mail API rewrites markup, so only the text is compared). Undefined for any other signature,
 * so a signature the member wrote or changed by hand is never replaced.
 */
export function blueprintSignatureRole(html: string, name: string): string | undefined {
  const cell = new DOMParser().parseFromString(html, "text/html").body.querySelector("table td");
  const strong = cell?.querySelector("strong");
  if (!cell || !strong || strong.textContent !== name) return undefined;
  const role = (cell.textContent ?? "").slice(name.length).replace(/\s+/g, " ").trim();
  if (!role) return undefined;
  // With the wordmark (served over https) or with "Stevens Blueprint" as text (a plain-http dev server).
  const unedited = [blueprintSignature({ name, role }, "https://wordmark.invalid"), blueprintSignature({ name, role }, undefined)].map(textOf);
  return unedited.includes(textOf(html)) ? role : undefined;
}
