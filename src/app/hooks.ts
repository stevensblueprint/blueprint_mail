import { useEffect, useState, useSyncExternalStore } from "react";

/** Layout breakpoints. CSS in app.css uses the same numbers. */
export const PHONE_MAX = 759;
export const RAIL_AUTO_COLLAPSE_MAX = 1279;
/** The details panel starts open only where it fits beside a full reading column. */
export const DETAILS_DEFAULT_MIN = 1680;

export function useMediaQuery(query: string): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(query);
      mq.addEventListener("change", cb);
      return () => mq.removeEventListener("change", cb);
    },
    () => window.matchMedia(query).matches,
  );
}

export function useLayout() {
  const phone = useMediaQuery(`(max-width: ${PHONE_MAX}px)`);
  const narrowRail = useMediaQuery(`(max-width: ${RAIL_AUTO_COLLAPSE_MAX}px)`);
  const wide = useMediaQuery(`(min-width: ${DETAILS_DEFAULT_MIN}px)`);
  return { phone, narrowRail, wide };
}

/** A clock for relative ages ("3m"), refreshed once a minute. */
export function useNow(intervalMs = 60_000): number {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const t = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(t);
  }, [intervalMs]);
  return now;
}

export function errorMessage(err: unknown): string {
  return err instanceof Error && err.message ? err.message : "An unexpected error stopped this. Try again.";
}
