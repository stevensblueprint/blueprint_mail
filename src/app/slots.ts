import type { ReactNode } from "react";
import type { ConversationDetail, MailboxSummary, Me } from "@/api/types";

/** Given to "New email". The shell mounts it while it is open. */
export interface NewEmailContext {
  me: Me;
  /** The mailbox the list is scoped to, if one; undefined for All mailboxes. */
  mailboxId?: string;
  /**
   * "pane": the shell renders it in the reading pane, in place of the conversation, with nothing
   * dimmed. "sheet": it covers the screen itself (phones).
   */
  placement: "pane" | "sheet";
  /** Closes it (after a confirmed send, or when the member closes it). The draft stays. */
  onClose: () => void;
}

/** Given to the reply composer rendered under a thread. */
export interface ReplyComposerContext {
  me: Me;
  conversation: ConversationDetail;
  mailbox?: MailboxSummary;
}

/** Given to the first sign-in card. */
export interface WelcomeContext {
  me: Me;
  /** First sign-in: the card takes focus. Offered again after a send, it waits to be reached. */
  autoFocus: boolean;
  /** Hides the card (after Finish or Skip, which save first). */
  onClose: () => void;
}

/** Given to the settings screen at /settings/{section}. */
export interface SettingsContext {
  me: Me;
  section: string;
  /** Opens another section; the shell keeps the URL in step. */
  onNavigate: (section: string) => void;
}

/**
 * Integration points owned by the compose and settings features (wired in src/main.tsx).
 * Each control is rendered only when its slot is provided, so the shell never shows a dead button.
 * Sends and saves update the shared query cache themselves (src/api/cache.ts), so slots need no
 * refresh callbacks.
 */
export interface MailShellSlots {
  /** Adds "New email" to the sidebar and the phone top bar; renders the composer while open. */
  renderNewEmail?: (ctx: NewEmailContext) => ReactNode;
  /** Renders below the last message of an open conversation. */
  renderReplyComposer?: (ctx: ReplyComposerContext) => ReactNode;
  /** The first sign-in card, floating over the inbox while the member's profile isn't set up. */
  renderWelcome?: (ctx: WelcomeContext) => ReactNode;
  /** Loads the composer's code ahead of use (row hover, and once the inbox is idle). */
  warmCompose?: () => void;
  /** Adds Settings to the account menu and the /settings routes. The first section is the default. */
  settings?: {
    sections: readonly string[];
    render: (ctx: SettingsContext) => ReactNode;
  };
}
