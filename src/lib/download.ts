/**
 * Downloads the file at `url` from this tab. The mail service signs download links with
 * `Content-Disposition: attachment`, so following one here saves the file and leaves the app as it
 * is. Unlike a new tab, a same-tab download is allowed after the link has been awaited (Safari
 * blocks a tab opened then), and nothing is left open. A temporary link rather than
 * `location.assign`, because a link can carry its own referrer policy: the app's address is never
 * sent with the signed link.
 */
export function downloadHere(url: string) {
  const a = document.createElement("a");
  a.href = url;
  a.rel = "noreferrer";
  a.referrerPolicy = "no-referrer";
  a.hidden = true;
  document.body.append(a);
  a.click();
  a.remove();
}
