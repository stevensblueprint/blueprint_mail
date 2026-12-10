import type { ReactNode } from "react";
import { AlertTriangle, ArrowRight, Send } from "lucide-react";
import type { AuditEntry, ConversationStatus } from "@/api/types";
import { messageTime, shortTime } from "@/lib/format";
import { Avatar } from "./basics";
import { StatusLabel } from "./status";

const STATUS_VALUES: ConversationStatus[] = ["needs_response", "waiting", "resolved"];
const pick = (v?: string) => STATUS_VALUES.find((s) => s === v);

/** Parses the API's "waiting → resolved" detail. */
export function statusChange(detail?: string): { from?: ConversationStatus; to?: ConversationStatus } {
  if (!detail) return {};
  const [a, b] = detail.split(/\s*(?:→|->)\s*/);
  return b === undefined ? { to: pick(a) } : { from: pick(a), to: pick(b) };
}

export function describe(entry: AuditEntry): ReactNode {
  switch (entry.action) {
    case "ingested":
      return <span>Email received</span>;
    case "replied":
      return (
        <>
          <strong>{entry.actor.name}</strong> replied
        </>
      );
    case "composed":
      return (
        <>
          <strong>{entry.actor.name}</strong> sent a new email
        </>
      );
    case "status_changed": {
      const { from, to } = statusChange(entry.detail);
      return (
        <>
          <strong>{entry.actor.name}</strong>
          <span>changed the status</span>
          {from ? <StatusLabel status={from} plain /> : null}
          {from ? <ArrowRight size={13} aria-label="to" /> : null}
          {to ? <StatusLabel status={to} plain /> : <span>{entry.detail}</span>}
        </>
      );
    }
    case "send_failed":
      return (
        <>
          <strong>{entry.actor.name}</strong>
          <span>tried to send, but it didn’t go out</span>
        </>
      );
    case "send_unknown":
      return (
        <>
          <strong>{entry.actor.name}</strong>
          <span>sent a message that wasn’t confirmed</span>
        </>
      );
    case "trashed":
      return (
        <>
          <strong>{entry.actor.name}</strong>
          <span>moved this to Trash</span>
        </>
      );
    case "restored":
      return (
        <>
          <strong>{entry.actor.name}</strong>
          <span>restored this from Trash</span>
        </>
      );
  }
}

/**
 * Status changes only, oldest first: "Bob Ruiz set Waiting", then when. A change an E-Board member
 * made shows their avatar, ringed in the mailbox's colour.
 */
export function ActivityStrip({
  entries,
  now,
  ring,
  photoFor,
  onPhotoError,
}: {
  entries: AuditEntry[];
  now?: number;
  ring?: string;
  photoFor?: (sub: string) => string | undefined;
  onPhotoError?: () => void;
}) {
  return (
    <ul className="bp-activity">
      {entries.map((e, i) => {
        const { to } = statusChange(e.detail);
        const member = e.actor.sub !== "system";
        return (
          <li key={`${e.at}-${i}`}>
            <span className="bp-activity-text">
              {member ? (
                <Avatar
                  person={{ address: `${e.actor.sub}@blueprint`, name: e.actor.name }}
                  size={24}
                  ring={ring}
                  photoUrl={photoFor?.(e.actor.sub)}
                  onPhotoError={onPhotoError}
                />
              ) : null}
              <strong>{e.actor.name}</strong>
              <span>set</span>
              {to ? <StatusLabel status={to} plain /> : <span>{e.detail}</span>}
            </span>
            <time dateTime={e.at} title={messageTime(e.at)}>
              {shortTime(e.at, now)}
            </time>
          </li>
        );
      })}
    </ul>
  );
}

export function Timeline({
  items,
}: {
  items: { key: string; title: ReactNode; detail?: ReactNode; at?: string; tone?: "done" | "pending" | "bad" | "good" }[];
}) {
  return (
    <ol className="bp-timeline">
      {items.map((it) => (
        <li key={it.key}>
          <span className="bp-timeline-dot" data-tone={it.tone ?? "done"} aria-hidden="true" />
          <span className="bp-timeline-body">
            <span style={{ color: "var(--bp-ink)", fontSize: "var(--bp-text-sm)" }}>{it.title}</span>
            {it.detail ? <span>{it.detail}</span> : null}
          </span>
          {it.at ? <time dateTime={it.at}>{messageTime(it.at)}</time> : <span />}
        </li>
      ))}
    </ol>
  );
}

export function EventLine({ entry }: { entry: AuditEntry }) {
  const icon =
    entry.action === "send_failed" || entry.action === "send_unknown" ? (
      <AlertTriangle size={13} aria-hidden="true" />
    ) : entry.action === "replied" || entry.action === "composed" ? (
      <Send size={13} aria-hidden="true" />
    ) : null;
  return (
    <div className="bp-event" role="note">
      <span>
        {icon}
        {describe(entry)}
        <time dateTime={entry.at}>· {messageTime(entry.at)}</time>
      </span>
    </div>
  );
}
