/*
 * Development only. Mounts the reply composer, the new-email dialog and settings against the local mail
 * API so they can be checked without the app shell. Query string:
 *   ?user=alice|bob|dana   who is signed in (local API dev users)
 *   ?view=reply|settings   what to show (default reply)
 *   ?section=signatures|templates|mailboxes
 *   ?conv=<conversation id> which conversation to reply to (default: the first that needs a response)
 *   ?compose=1             open the new-email dialog on load
 */
import { StrictMode, useEffect, useState } from "react";
import { QueryClientProvider } from "@tanstack/react-query";
import { createQueryClient } from "@/api/queryClient";
import { createRoot } from "react-dom/client";
import { api, setTokenSource } from "@/api/client";
import type { ConversationDetail, Me, SendResponse } from "@/api/types";
import { Button, Segmented, TooltipProvider } from "@/design";
import { NewEmailComposer, ReplyComposer } from "@/features/compose";
import { SettingsScreen, type SettingsSection } from "@/features/settings";
import "@/design";
import "./harness.css";

const params = new URLSearchParams(window.location.search);
const user = /^[a-z]{1,32}$/.test(params.get("user") ?? "") ? params.get("user")! : "alice";
setTokenSource(async () => `local-dev:${user}`);

type View = "reply" | "settings";

function setQuery(patch: Record<string, string | undefined>) {
  const p = new URLSearchParams(window.location.search);
  for (const [k, v] of Object.entries(patch)) {
    if (v === undefined) p.delete(k);
    else p.set(k, v);
  }
  window.history.replaceState(null, "", `?${p.toString()}`);
}

/** The conversation with this id, or the first that needs a response. */
async function findConversation(id?: string): Promise<ConversationDetail | undefined> {
  const list = await api.conversations({ view: "all" });
  const pick = id
    ? list.conversations.find((c) => c.id === id)
    : (list.conversations.find((c) => c.status === "needs_response" && c.flags.length === 0) ?? list.conversations[0]);
  return pick ? api.conversation(pick.mailboxId, pick.id) : undefined;
}

function Harness() {
  const [me, setMe] = useState<Me>();
  const [conversation, setConversation] = useState<ConversationDetail>();
  const [error, setError] = useState<string>();
  const [view, setView] = useState<View>(params.get("view") === "settings" ? "settings" : "reply");
  const [section, setSection] = useState<SettingsSection>(
    (["signatures", "templates", "mailboxes"] as const).find((s) => s === params.get("section")) ?? "signatures",
  );
  const [composeOpen, setComposeOpen] = useState(params.get("compose") === "1");
  const [last, setLast] = useState<SendResponse>();

  const loadConversation = (id?: string) =>
    findConversation(id).then((c) => (c ? setConversation(c) : setError("The local API has no conversations.")));

  useEffect(() => {
    api
      .me()
      .then(setMe)
      .then(() => findConversation(params.get("conv") ?? undefined))
      .then((c) => (c ? setConversation(c) : setError("The local API has no conversations.")))
      .catch(() => setError("Start the local mail API on the port in MAIL_API_PORT, then reload."));
  }, []);

  if (error) return <p className="hx-error">{error}</p>;
  if (!me) return <p className="hx-muted">Loading</p>;

  const latestInbound = conversation?.messages.filter((m) => m.direction === "inbound").at(-1);

  return (
    <div className="hx">
      <header className="hx-bar">
        <strong>Compose harness</strong>
        <span className="hx-muted">
          Signed in as {me.name} ({user})
        </span>
        <Segmented
          label="Show"
          value={view}
          options={[
            { value: "reply", label: "Reply" },
            { value: "settings", label: "Settings" },
          ]}
          onChange={(v) => {
            setView(v);
            setQuery({ view: v });
          }}
        />
        <Button variant="primary" onClick={() => setComposeOpen(true)}>
          New email
        </Button>
      </header>

      {view === "reply" && conversation ? (
        <main className="hx-thread">
          <h1 className="hx-subject">{conversation.subject}</h1>
          <p className="hx-muted" data-testid="conversation-meta">
            {conversation.mailboxId} · {conversation.status} · version {conversation.version} · {conversation.messages.length} messages
          </p>
          {latestInbound ? (
            <article className="hx-message">
              <p className="hx-from">
                {latestInbound.from.name ?? latestInbound.from.address} &lt;{latestInbound.from.address}&gt;
              </p>
              <p className="hx-text">{latestInbound.text}</p>
            </article>
          ) : null}
          <ReplyComposer
            conversation={conversation}
            me={me}
            onSent={(r) => {
              setLast(r);
              void loadConversation(conversation.id);
            }}
          />
        </main>
      ) : null}

      {view === "settings" ? (
        <div className="hx-settings">
          <SettingsScreen
            me={me}
            section={section}
            onNavigate={(s) => {
              setSection(s);
              setQuery({ section: s });
            }}
          />
        </div>
      ) : null}

      {last ? (
        <p className="hx-muted hx-last" data-testid="last-sent">
          Last send: {last.attempt.status}, conversation {last.conversation.id} is {last.conversation.status} (version{" "}
          {last.conversation.version})
        </p>
      ) : null}

      {composeOpen ? (
        <NewEmailComposer
          me={me}
          defaultMailboxId="npo"
          onSent={(r) => setLast(r)}
          onClose={() => {
            setComposeOpen(false);
            setQuery({ compose: undefined });
          }}
        />
      ) : null}
    </div>
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("harness: #root missing");
createRoot(root).render(
  <StrictMode>
    <QueryClientProvider client={createQueryClient()}>
      <TooltipProvider>
        <Harness />
      </TooltipProvider>
    </QueryClientProvider>
  </StrictMode>,
);
