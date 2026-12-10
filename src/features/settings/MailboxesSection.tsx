import type { MailboxSummary, Me, Provider } from "@/api/types";
import { ConnectionState, EmptyState, MailboxDot, Properties } from "@/design";

const PROVIDER: Record<Provider, string> = { ses: "Amazon SES", gmail: "Gmail", graph: "Microsoft 365" };

export function MailboxesSection({ me }: { me: Me }) {
  if (!me.mailboxes.length) {
    return (
      <div className="bp-card set-empty">
        <EmptyState title="No mailboxes yet">Mailboxes show up here once an E-Board admin connects them.</EmptyState>
      </div>
    );
  }
  // The sidebar lists only mailboxes that can be used; the rest are explained here.
  const usable = me.mailboxes.filter((m) => m.status === "active" || m.status === "reconnect_required");
  const other = me.mailboxes.filter((m) => !usable.includes(m));
  return (
    <div className="set-section-body">
      {usable.length ? (
        <ul className="set-mailboxes" aria-label="Connected mailboxes">
          {usable.map((m) => (
            <MailboxCard key={m.id} mailbox={m} />
          ))}
        </ul>
      ) : null}
      {other.length ? (
        <section className="set-mb-group" aria-labelledby="set-mb-other">
          <h3 id="set-mb-other" className="set-subtitle">
            Other mailboxes
          </h3>
          <p className="set-muted">These can’t be used yet, so they aren’t in the sidebar.</p>
          <ul className="set-mailboxes" aria-label="Other mailboxes">
            {other.map((m) => (
              <MailboxCard key={m.id} mailbox={m} />
            ))}
          </ul>
        </section>
      ) : null}
    </div>
  );
}

function MailboxCard({ mailbox: m }: { mailbox: MailboxSummary }) {
  return (
    <li className="bp-card set-mb">
      <div className="set-mb-head">
        <MailboxDot mailboxId={m.id} />
        <div className="set-mb-name">
          <strong>{m.displayName}</strong>
          <span>{m.address}</span>
        </div>
        <ConnectionState status={m.status} />
      </div>
      {m.statusDetail ? <p className="set-mb-detail">{m.statusDetail}</p> : null}
      <Properties
        rows={[
          { label: "Provider", value: PROVIDER[m.provider] },
          { label: "Can send", value: m.canSend ? "Yes" : "No" },
        ]}
      />
    </li>
  );
}
