import { useSyncExternalStore } from "react";
import type { Me } from "@/api/types";

/**
 * When the welcome card shows: on first sign-in until it is finished or skipped, and once more
 * after someone who skipped it (and still has no role) sends their first email from this browser.
 */

const OFFERED_KEY = "bp-mail:welcome-offered";
let offered = false;
const listeners = new Set<() => void>();

function emit(): void {
  for (const l of listeners) l();
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

function offeredBefore(sub: string): boolean {
  try {
    return window.localStorage.getItem(`${OFFERED_KEY}:${sub}`) === "1";
  } catch {
    return false;
  }
}

function rememberOffered(sub: string): void {
  try {
    window.localStorage.setItem(`${OFFERED_KEY}:${sub}`, "1");
  } catch {
    // Private mode or storage blocked: the card may be offered again in a later session.
  }
}

/** Called after a send goes out. Shows the card again once, without holding up the send. */
export function offerWelcomeAfterSend(me: Me): void {
  if (!me.profile.onboardedAt || me.profile.role || offeredBefore(me.sub)) return;
  rememberOffered(me.sub);
  offered = true;
  emit();
}

export function closeWelcomeOffer(): void {
  if (!offered) return;
  offered = false;
  emit();
}

/** True while the card is offered again after a send. */
export function useWelcomeOffer(): boolean {
  return useSyncExternalStore(subscribe, () => offered, () => false);
}
