/**
 * Motion timings for script-driven animation (Web Animations API), read from the same tokens the
 * CSS uses (`--bp-fast`, `--bp-base`, `--bp-slow` in tokens.css). Under reduced motion those
 * tokens are 0ms, so every animation started through here is skipped and the end state applies.
 */

export type MotionToken = "fast" | "base" | "slow";

/** Fallbacks when the stylesheet isn't loaded (unit tests): no motion. */
const FALLBACK_MS = 0;

/** The token's duration in milliseconds, or 0 when motion is reduced or the token is missing. */
export function motionMs(token: MotionToken): number {
  if (typeof window === "undefined" || typeof document === "undefined") return FALLBACK_MS;
  if (window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) return 0;
  const raw = getComputedStyle(document.documentElement).getPropertyValue(`--bp-${token}`).trim();
  const n = Number.parseFloat(raw);
  if (!Number.isFinite(n)) return FALLBACK_MS;
  return raw.endsWith("ms") ? n : raw.endsWith("s") ? n * 1000 : n;
}

/** The design system's ease-out (`--bp-ease`): fast response, soft landing. */
export const EASE_OUT = "cubic-bezier(0.2, 0, 0, 1)";

/**
 * Starts `keyframes` on `el` when motion is allowed and `el.animate` exists; resolves when it ends
 * or is cancelled. Never rejects, so callers can always continue to the end state.
 */
export function play(el: Element, keyframes: Keyframe[], ms: number, options: KeyframeAnimationOptions = {}): Promise<void> {
  if (ms <= 0 || typeof el.animate !== "function") return Promise.resolve();
  const a = el.animate(keyframes, { duration: ms, easing: EASE_OUT, ...options });
  return a.finished.then(
    () => undefined,
    () => undefined,
  );
}
