import type { Address } from "@/api/types";
import { listText } from "@/lib/format";

/** Same rule the mail API applies (service.ts EMAIL). */
const EMAIL = /^[^\s@<>()",;:\\[\]]+@[A-Za-z0-9-]+(\.[A-Za-z0-9-]+)+$/;

export function isEmail(address: string): boolean {
  return address.length <= 254 && EMAIL.test(address);
}

/**
 * Splits typed or pasted text into addresses. Accepts "name@example.org", "Name <name@example.org>"
 * and "\"Last, First\" <name@example.org>", separated by commas, semicolons, spaces or new lines.
 * Returns the valid addresses and the pieces that are not addresses, in the order they appeared.
 */
export function parseRecipients(text: string): { valid: Address[]; invalid: string[] } {
  const valid: Address[] = [];
  const invalid: string[] = [];
  const named = /\s*(?:"([^"]*)"|([^<,;"@]*?))\s*<([^>]*)>\s*[,;]?/y;
  let rest = text.replace(/\r/g, "");
  for (rest = rest.replace(/^[\s,;]+/, ""); rest; rest = rest.replace(/^[\s,;]+/, "")) {
    named.lastIndex = 0;
    const m = named.exec(rest);
    if (m) {
      const address = m[3]!.trim().toLowerCase();
      const name = (m[1] ?? m[2] ?? "").trim().replace(/\s+/g, " ");
      if (isEmail(address)) valid.push(name ? { address, name } : { address });
      else invalid.push(m[0].replace(/[,;]\s*$/, "").trim());
      rest = rest.slice(m[0].length);
      continue;
    }
    const piece = /^[\s,;]*([^\s,;<]+)[\s,;]*/.exec(rest);
    if (!piece) {
      invalid.push(rest.trim());
      break;
    }
    const token = piece[1]!.replace(/^mailto:/i, "");
    if (isEmail(token)) valid.push({ address: token.toLowerCase() });
    else invalid.push(piece[1]!);
    rest = rest.slice(piece[0].length);
  }
  return { valid, invalid };
}

/** Adds addresses that are not already in the list (case-insensitive). */
export function mergeRecipients(list: Address[], add: Address[]): Address[] {
  const seen = new Set(list.map((a) => a.address.toLowerCase()));
  const out = [...list];
  for (const a of add) {
    if (seen.has(a.address.toLowerCase())) continue;
    seen.add(a.address.toLowerCase());
    out.push(a);
  }
  return out;
}

/** Names up to three bad entries, then "and 2 more", so none drop out of the message unseen. */
export function invalidMessage(invalid: string[]): string {
  const shown = invalid.slice(0, 3).map((s) => `“${s}”`);
  const rest = invalid.length - shown.length;
  const items = rest > 0 ? [...shown, `${rest} more`] : shown;
  return invalid.length === 1 ? `${listText(items)} isn’t an email address.` : `${listText(items)} aren’t email addresses.`;
}
