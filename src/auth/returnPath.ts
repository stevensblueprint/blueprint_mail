/**
 * The page to return to after managed login. Stored in sessionStorage (this tab only) before the
 * redirect; every access is wrapped because storage can be blocked. Anything that is not a
 * same-origin path falls back to "/", so the value can never send the user to another site.
 */
const KEY = "bp-mail:return-to";
const AUTH_PAGES = /^\/(callback|logout)(?:[/?#]|$)/;

/** True when the text has a C0 control character (U+0000 to U+001F), e.g. a newline or a tab. */
function hasControlCharacter(value: string): boolean {
  for (let i = 0; i < value.length; i++) if (value.charCodeAt(i) < 0x20) return true;
  return false;
}

export function safeReturnPath(value: unknown): string {
  if (typeof value !== "string" || value.length > 2000) return "/";
  if (!value.startsWith("/") || value.startsWith("//") || value.startsWith("/\\")) return "/";
  if (hasControlCharacter(value) || AUTH_PAGES.test(value)) return "/";
  return value;
}

export function rememberReturnPath(path: string): void {
  try {
    window.sessionStorage.setItem(KEY, safeReturnPath(path));
  } catch {
    // Storage blocked: the user lands on the inbox instead of the deep link.
  }
}

export function takeReturnPath(): string {
  try {
    const value = window.sessionStorage.getItem(KEY);
    window.sessionStorage.removeItem(KEY);
    return safeReturnPath(value);
  } catch {
    return "/";
  }
}
