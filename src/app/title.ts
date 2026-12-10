import { useEffect } from "react";
import { countText } from "@/lib/format";

export const APP_NAME = "Blueprint Mail";

/**
 * The browser tab's text: the page, then the app, with the Needs response count in front when
 * there is one. "(3) Needs response · Blueprint Mail", "Settings · Blueprint Mail". `atLeast` marks a
 * count from a tally that stopped short: "(55+) Needs response · Blueprint Mail".
 */
export function documentTitle(page?: string, needsResponse = 0, atLeast = false): string {
  const base = page ? `${page} · ${APP_NAME}` : APP_NAME;
  return needsResponse > 0 ? `(${countText(needsResponse, atLeast)}) ${base}` : base;
}

/** Sets the tab text while the calling screen is shown. `undefined` leaves it alone. */
export function useDocumentTitle(title: string | undefined): void {
  useEffect(() => {
    if (title !== undefined) document.title = title;
  }, [title]);
}
