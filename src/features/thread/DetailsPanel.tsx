import { useEffect, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { Check, Copy, X } from "lucide-react";
import { contactHistoryQuery } from "@/api/queries";
import type { ConversationDetail, MailboxSummary } from "@/api/types";
import { Avatar, IconButton, StatusGlyph } from "@/design";
import { displayName, domainOf, messageTime, shortTime, STATUS_LABEL } from "@/lib/format";
import { inboxPath, useLocation } from "@/lib/router";

/** Copies the address; the button says what happened for a moment, and a status line reads it out. */
function CopyAddress({ address }: { address: string }) {
  const [result, setResult] = useState<"copied" | "failed">();
  useEffect(() => {
    if (!result) return;
    const t = window.setTimeout(() => setResult(undefined), 1600);
    return () => window.clearTimeout(t);
  }, [result]);
  const copy = () => {
    // The Clipboard API is missing outside secure contexts
    if (!("clipboard" in navigator)) return setResult("failed");
    navigator.clipboard.writeText(address).then(
      () => setResult("copied"),
      () => setResult("failed"),
    );
  };
  const said = result === "copied" ? "Email address copied" : result === "failed" ? "Couldn’t copy. Select the address and copy it yourself." : "";
  return (
    <>
      <IconButton label={result === "copied" ? "Copied" : "Copy email address"} onClick={copy}>
        {result === "copied" ? <Check /> : <Copy />}
      </IconButton>
      <span className="bp-visually-hidden" role="status">
        {said}
      </span>
    </>
  );
}

/**
 * Who this conversation is with: the contact's name, address and first email, then the other
 * conversations the team has had with them. Status and activity live in the thread itself.
 */
export function DetailsPanel({
  conversation: c,
  mailbox,
  onClose,
  layout = "panel",
  now,
}: {
  conversation: ConversationDetail;
  mailbox?: MailboxSummary;
  onClose: () => void;
  /** "page": inside the phone's Details page, which supplies its own title, Back and status card. */
  layout?: "panel" | "page";
  now: number;
}) {
  const contact = c.participants[0];
  const firstInbound = c.messages.find((m) => m.direction === "inbound");
  const sheet = layout === "page";
  const Root = sheet ? "div" : "aside";
  return (
    <Root className="details" data-layout={layout} aria-label={sheet ? undefined : "Conversation details"}>
      <div className="details-head">
        <h2>Contact</h2>
        {sheet ? null : (
          <IconButton label="Close details" onClick={onClose}>
            <X />
          </IconButton>
        )}
      </div>

      {contact ? (
        <>
          <div className="details-contact">
            <Avatar person={contact} size={48} />
            <div>
              <p className="details-name" title={displayName(contact)}>
                {displayName(contact)}
              </p>
              <p className="details-org">{domainOf(contact.address)}</p>
            </div>
          </div>
          <dl className="details-facts">
            <div>
              <dt>Email</dt>
              <dd className="details-email">
                <a href={`mailto:${contact.address}`} title={contact.address}>
                  {contact.address}
                </a>
                <CopyAddress address={contact.address} />
              </dd>
            </div>
            <div>
              <dt>First email</dt>
              <dd className="bp-num">{firstInbound ? messageTime(firstInbound.date) : <span className="muted">None received</span>}</dd>
            </div>
            {c.participants.length > 1 ? (
              <div>
                <dt>Also included</dt>
                <dd>{c.participants.slice(1).map(displayName).join(", ")}</dd>
              </div>
            ) : null}
            {mailbox ? (
              <div>
                <dt>Mailbox</dt>
                <dd>{mailbox.address}</dd>
              </div>
            ) : null}
          </dl>
          <History address={contact.address} name={contact.name} exceptId={c.id} now={now} />
        </>
      ) : (
        <p className="muted">No contact on this conversation.</p>
      )}
    </Root>
  );
}

function History({ address, name, exceptId, now }: { address: string; name?: string; exceptId: string; now: number }) {
  const { navigate } = useLocation();
  const past = useQuery(contactHistoryQuery(address, exceptId)).data;
  const first = name?.trim().split(/\s+/)[0] || address;
  return (
    <section className="details-history" aria-labelledby="details-history-title">
      <h3 id="details-history-title">History with {first}</h3>
      {past?.length ? (
        <ul>
          {past.slice(0, 8).map((p) => {
            const href = inboxPath(p.mailboxId, p);
            return (
              <li key={`${p.mailboxId}/${p.id}`}>
                <a
                  href={href}
                  onClick={(e) => {
                    if (e.metaKey || e.ctrlKey || e.shiftKey || e.button !== 0) return;
                    e.preventDefault();
                    navigate(href);
                  }}
                >
                  <StatusGlyph status={p.status} title={STATUS_LABEL[p.status]} />
                  <span className="details-history-subject">{p.subject || "(no subject)"}</span>
                  <time dateTime={p.lastActivityAt}>{shortTime(p.lastActivityAt, now)}</time>
                </a>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="muted">{past ? "No other conversations yet." : "Loading…"}</p>
      )}
    </section>
  );
}
