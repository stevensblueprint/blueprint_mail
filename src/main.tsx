import { StrictMode, Suspense } from "react";
import { createRoot } from "react-dom/client";
import { QueryClientProvider } from "@tanstack/react-query";
import "@/design";
import "./app.css";
import "@/features/inbox/inbox.css";
import "@/features/thread/thread.css";
import { createQueryClient } from "@/api/queryClient";
import { App } from "@/app/App";
import { LoadBoundary } from "@/app/LoadBoundary";
import { installPreloadRecovery } from "@/app/preloadRecovery";
import type { MailShellSlots } from "@/app/slots";
import { createAuth } from "@/auth/auth";
import { AuthProvider } from "@/auth/AuthContext";
import { readAuthConfig } from "@/auth/config";
import { NewEmailComposer, preloadCompose, ReplyComposer, SettingsScreen, WelcomeCard } from "@/features/lazy";
import { SETTINGS_SECTIONS } from "@/features/settings/sections";

const root = document.getElementById("root");
if (!root) throw new Error("Blueprint Mail: #root is missing from index.html");

// A tab left open across a deploy reloads once when a lazy chunk is gone.
installPreloadRecovery();

// Cognito managed login, or the local dev user on the development server only. Sets the API token source.
const auth = createAuth(readAuthConfig(import.meta.env, { dev: import.meta.env.DEV }));
const queryClient = createQueryClient();

// The inbox shell renders these features through slots, so it never depends on them directly.
// Each is loaded on demand: the editor is not part of the first download.
const slots: MailShellSlots = {
  renderNewEmail: ({ me, mailboxId, placement, onClose }) => (
    <LoadBoundary what="the composer">
      <Suspense fallback={null}>
        <NewEmailComposer me={me} defaultMailboxId={mailboxId} placement={placement} onClose={onClose} />
      </Suspense>
    </LoadBoundary>
  ),
  renderReplyComposer: ({ me, conversation, mailbox }) => (
    <LoadBoundary what="the reply box">
      <Suspense fallback={<div className="reply-loading" role="status" aria-label="Loading the reply box" />}>
        <ReplyComposer me={me} conversation={conversation} mailbox={mailbox} />
      </Suspense>
    </LoadBoundary>
  ),
  renderWelcome: ({ me, autoFocus, onClose }) => (
    <LoadBoundary what="the welcome card">
      <Suspense fallback={null}>
        <WelcomeCard me={me} autoFocus={autoFocus} onClose={onClose} />
      </Suspense>
    </LoadBoundary>
  ),
  warmCompose: preloadCompose,
  settings: {
    sections: SETTINGS_SECTIONS,
    render: ({ me, section, onNavigate }) => (
      <LoadBoundary what="settings">
        <Suspense fallback={<p className="settings-loading" role="status">Loading settings</p>}>
          <SettingsScreen
            me={me}
            section={SETTINGS_SECTIONS.find((s) => s === section) ?? SETTINGS_SECTIONS[0]!}
            onNavigate={onNavigate}
          />
        </Suspense>
      </LoadBoundary>
    ),
  },
};

function start(mount: HTMLElement) {
  createRoot(mount).render(
    <StrictMode>
      <QueryClientProvider client={queryClient}>
        <AuthProvider auth={auth}>
          <App slots={slots} />
        </AuthProvider>
      </QueryClientProvider>
    </StrictMode>,
  );
}

// Dev only: ?stress=<scenario> swaps the API for worst-case data or failures (src/dev/stress.ts).
// import.meta.env.DEV is false in production builds, so this branch and the module are dropped.
if (import.meta.env.DEV) {
  void import("@/dev/stress").then((stress) => {
    const scenario = stress.scenarioFromUrl();
    if (scenario) stress.install(scenario);
    start(root);
  });
} else {
  start(root);
}
