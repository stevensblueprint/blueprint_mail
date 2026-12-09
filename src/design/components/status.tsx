import { forwardRef, type ButtonHTMLAttributes } from "react";
import type { ConversationStatus, MailboxStatus } from "@/api/types";
import { STATUS_LABEL } from "@/lib/format";

/**
 * Each status uses a distinct glyph as well as color:
 *   needs_response: half-filled circle (someone has to act)
 *   waiting:        dotted circle (the ball is with them)
 *   resolved:       filled circle with a check
 */
export function StatusGlyph({ status, title }: { status: ConversationStatus; title?: string }) {
  const common = {
    className: "bp-status-glyph",
    "data-status": status,
    viewBox: "0 0 14 14",
    role: title ? "img" : undefined,
    "aria-label": title,
    "aria-hidden": title ? undefined : true,
  } as const;
  if (status === "needs_response") {
    return (
      <svg {...common}>
        <circle cx="7" cy="7" r="5.75" fill="none" stroke="currentColor" strokeWidth="1.5" />
        <path d="M7 3a4 4 0 0 1 0 8z" fill="currentColor" />
      </svg>
    );
  }
  if (status === "waiting") {
    return (
      <svg {...common}>
        <circle
          cx="7"
          cy="7"
          r="5.75"
          fill="none"
          stroke="currentColor"
          strokeWidth="1.5"
          strokeDasharray="1.6 2.2"
          strokeLinecap="round"
        />
      </svg>
    );
  }
  return (
    <svg {...common}>
      <circle cx="7" cy="7" r="6.5" fill="currentColor" />
      <path
        d="M4.3 7.2l1.8 1.8 3.6-3.8"
        fill="none"
        style={{ stroke: "var(--bp-surface)" }}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
    </svg>
  );
}

/** Glyph plus word. Use `plain` inside dense text (activity lines). */
export function StatusLabel({ status, plain }: { status: ConversationStatus; plain?: boolean }) {
  return (
    <span className="bp-status" data-status={status} data-plain={plain ? "" : undefined}>
      <StatusGlyph status={status} />
      {STATUS_LABEL[status]}
    </span>
  );
}

export const StatusButton = forwardRef<
  HTMLButtonElement,
  ButtonHTMLAttributes<HTMLButtonElement> & { status: ConversationStatus }
>(function StatusButton({ status, type = "button", children, ...rest }, ref) {
  return (
    <button
      ref={ref}
      type={type}
      className="bp-status"
      data-status={status}
      aria-label={`Status: ${STATUS_LABEL[status]}. Change status`}
      {...rest}
    >
      <StatusGlyph status={status} />
      {STATUS_LABEL[status]}
      {children}
    </button>
  );
});

const CONNECTION_LABEL: Record<MailboxStatus, string> = {
  active: "Connected",
  not_connected: "Not connected",
  reconnect_required: "Reconnect needed",
  unavailable: "Unavailable",
};

export function ConnectionState({ status }: { status: MailboxStatus }) {
  return (
    <span className="bp-conn" data-state={status}>
      {CONNECTION_LABEL[status]}
    </span>
  );
}
