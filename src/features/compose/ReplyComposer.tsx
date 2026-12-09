import type { ConversationDetail, MailboxSummary, Me, SendResponse } from "@/api/types";
import { Composer } from "./Composer";
import { replyDraftKey } from "./drafts";

/**
 * The reply box under a thread. From is fixed to the conversation's mailbox; To and Cc start from
 * `conversation.replyDefaults`. A confirmed send updates the shared query cache itself; `onSent`
 * runs after that, for callers that want to know (the dev harness).
 */
export function ReplyComposer({
  conversation,
  mailbox,
  me,
  onSent,
}: {
  conversation: ConversationDetail;
  /** Defaults to the conversation's mailbox from `me.mailboxes`. */
  mailbox?: MailboxSummary;
  me: Me;
  onSent?: (result: SendResponse) => void;
}) {
  const box = mailbox ?? me.mailboxes.find((m) => m.id === conversation.mailboxId);
  const key = replyDraftKey(me.sub, conversation.mailboxId, conversation.id);
  if (!box) {
    return (
      <p className="bp-notice">
        This conversation’s mailbox isn’t set up in Blueprint Mail, so you can’t reply here.
      </p>
    );
  }
  return (
    <section className="cmp-reply" aria-label="Reply">
      <Composer key={key} me={me} draftKey={key} mode={{ kind: "reply", conversation, mailbox: box }} onSent={onSent} />
    </section>
  );
}
