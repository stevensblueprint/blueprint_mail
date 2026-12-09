const KEY = "bp-mail:preload-reload-at";
/** A second failure within this window means the reload did not help: stop and show the error. */
const WINDOW_MS = 60_000;

/**
 * After a deploy, `aws s3 sync --delete` removes the old hashed chunks, so a tab opened before it
 * fails to lazy-load the editor or settings. Vite fires `vite:preloadError`; reloading once picks up
 * the new index.html. A sessionStorage stamp stops reload loops; without storage there is no guard,
 * so the app does not reload and the error boundary shows instead.
 */
export function installPreloadRecovery(win: Window = window): () => void {
  const onError = (event: Event) => {
    let last = 0;
    try {
      last = Number(win.sessionStorage.getItem(KEY)) || 0;
    } catch {
      return;
    }
    if (Date.now() - last < WINDOW_MS) return;
    try {
      win.sessionStorage.setItem(KEY, String(Date.now()));
    } catch {
      return;
    }
    event.preventDefault();
    win.location.reload();
  };
  win.addEventListener("vite:preloadError", onError);
  return () => win.removeEventListener("vite:preloadError", onError);
}
