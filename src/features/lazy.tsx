import { lazy } from "react";

/**
 * The composer (with the TipTap editor) and settings load on demand, so reading mail never waits
 * for the editor. `preloadCompose` warms the same chunk on intent (hovering a row or New email)
 * and once the inbox is idle.
 */
const loadCompose = () => import("@/features/compose");
const loadSettings = () => import("@/features/settings");
const loadProfile = () => import("@/features/profile");

export function preloadCompose(): void {
  loadCompose().catch(() => undefined); // A failed warm-up is retried by the real load, which reports it.
}

export const ReplyComposer = lazy(() => loadCompose().then((m) => ({ default: m.ReplyComposer })));
export const NewEmailComposer = lazy(() => loadCompose().then((m) => ({ default: m.NewEmailComposer })));
export const SettingsScreen = lazy(() => loadSettings().then((m) => ({ default: m.SettingsScreen })));
export const WelcomeCard = lazy(() => loadProfile().then((m) => ({ default: m.WelcomeCard })));
