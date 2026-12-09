import { useId, useMemo, useRef, useState, type Ref } from "react";
import type { MailboxSummary, Me } from "@/api/types";
import { memberPerson } from "@/app/team";
import { Avatar, Button, TextInput } from "@/design";
import { previewSignatureHtml } from "@/features/editor/clean";
import { profileProblem, ROLE_MAX, useProfileActions } from "./actions";
import { PHOTO_ACCEPT } from "./photo";
import { blueprintSignature, brandOrigin } from "./signature";

export const ROLE_PLACEHOLDER = "VP of Outreach";

/**
 * Characters a From name can't carry: control characters up to U+007F, quotes, angle brackets,
 * parentheses, backslash and the address specials. The API turns them into spaces (sender.ts
 * SENDER_NAME_UNSAFE); this is the same set.
 */
// oxlint-disable-next-line no-control-regex -- control characters are exactly what the API strips from a From name
const SENDER_NAME_UNSAFE = /[\u0000-\u001f\u007f"<>()\\@,;:[\]]/g;

/** The longest member name the API keeps in a From name (sender.ts MAX_SENDER_PERSON). */
const MAX_SENDER_PERSON = 64;

/**
 * What recipients see as the sender name; mirrors the mail API's senderName(). `organization` is
 * `Me.senderOrganization`, the configured organisation, which is the same for every mailbox whatever
 * the mailbox's display name. A blank name, or one that already contains the organisation, gives the
 * organisation alone.
 */
export function senderLabel(name: string, organization: string): string {
  const person = name.replace(SENDER_NAME_UNSAFE, " ").replace(/\s+/g, " ").trim().slice(0, MAX_SENDER_PERSON);
  return person && !person.includes(organization) ? `${person} (${organization})` : organization;
}

/** The mailbox a preview sends from: the first that can send, else the first listed. */
function previewMailbox(me: Me): MailboxSummary | undefined {
  return me.mailboxes.find((m) => m.canSend && m.status === "active") ?? me.mailboxes[0];
}

/** The sign-in name, shown but not editable here. */
export function NameField({ name }: { name: string }) {
  const id = useId();
  return (
    <div className="bp-field">
      <label htmlFor={id}>Name</label>
      <TextInput id={id} value={name} readOnly aria-describedby={`${id}-hint`} className="prf-readonly" />
      <p id={`${id}-hint`}>From your Blueprint account, so it can’t be changed here.</p>
    </div>
  );
}

export function RoleField({
  value,
  onChange,
  error,
  inputRef,
  hint,
}: {
  value: string;
  onChange: (value: string) => void;
  error?: string;
  inputRef?: Ref<HTMLInputElement>;
  hint?: string;
}) {
  const id = useId();
  const described = error ? `${id}-error` : hint ? `${id}-hint` : undefined;
  return (
    <div className="bp-field">
      <label htmlFor={id}>Role</label>
      <TextInput
        ref={inputRef}
        id={id}
        value={value}
        placeholder={ROLE_PLACEHOLDER}
        maxLength={ROLE_MAX}
        autoComplete="organization-title"
        required
        aria-invalid={error ? true : undefined}
        aria-describedby={described}
        onChange={(e) => onChange(e.target.value)}
      />
      {error ? (
        <p id={`${id}-error`} data-error>
          {error}
        </p>
      ) : hint ? (
        <p id={`${id}-hint`}>{hint}</p>
      ) : null}
    </div>
  );
}

/** The member's avatar with Add a photo (or Change photo) and, in Settings, Remove. */
export function PhotoField({ me, removable = false }: { me: Me; removable?: boolean }) {
  const actions = useProfileActions();
  const input = useRef<HTMLInputElement>(null);
  const hintId = useId();
  const [busy, setBusy] = useState<"upload" | "remove">();
  const [problem, setProblem] = useState<string>();
  const [done, setDone] = useState("");
  const photo = me.profile.photoUrl;

  const run = async (kind: "upload" | "remove", work: () => Promise<unknown>, doneText: string) => {
    setBusy(kind);
    setProblem(undefined);
    setDone("");
    try {
      await work();
      setDone(doneText);
    } catch (err) {
      setProblem(profileProblem(err, "photo"));
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <div className="prf-photo">
      <Avatar person={memberPerson(me.profile)} size={64} photoUrl={photo} />
      <div className="prf-photo-main">
        <div className="prf-photo-actions">
          <Button size="sm" onClick={() => input.current?.click()} disabled={Boolean(busy)} aria-describedby={hintId}>
            {busy === "upload" ? "Uploading" : photo ? "Change photo" : "Add a photo"}
          </Button>
          {removable && photo ? (
            <Button
              size="sm"
              variant="ghost"
              disabled={Boolean(busy)}
              onClick={() => void run("remove", () => actions.remove(), "Photo removed")}
            >
              {busy === "remove" ? "Removing" : "Remove"}
            </Button>
          ) : null}
        </div>
        <p id={hintId} className="prf-hint">
          PNG or JPG, up to 1 MB. Your team sees it next to your replies.
        </p>
        {problem ? (
          <p className="prf-error" role="alert">
            {problem}
          </p>
        ) : null}
        <span className="bp-visually-hidden" role="status">
          {done}
        </span>
      </div>
      <input
        ref={input}
        type="file"
        accept={PHOTO_ACCEPT}
        hidden
        tabIndex={-1}
        aria-label="Photo file"
        onChange={(e) => {
          const file = e.target.files?.[0];
          e.target.value = "";
          if (file) void run("upload", () => actions.upload(file), "Photo saved");
        }}
      />
    </div>
  );
}

/** The From line and the Blueprint signature, as recipients see them, with the role as typed. */
export function SenderPreview({ me, role }: { me: Me; role: string }) {
  const mailbox = previewMailbox(me);
  const name = me.profile.name || me.name;
  const typed = role.replace(/\s+/g, " ").trim();
  const html = useMemo(
    () => previewSignatureHtml(blueprintSignature({ name, role: typed || "Your role" }, brandOrigin()), "prf-sig-link"),
    [name, typed],
  );
  return (
    <figure className="prf-preview">
      <figcaption className="prf-preview-label">What recipients see</figcaption>
      <div className="prf-preview-mail">
        {mailbox ? (
          <p className="prf-preview-from">
            <strong>{senderLabel(name, me.senderOrganization)}</strong> <span>&lt;{mailbox.address}&gt;</span>
          </p>
        ) : null}
        <div className="prf-preview-sig" data-empty-role={typed ? undefined : ""} dangerouslySetInnerHTML={{ __html: html }} />
      </div>
    </figure>
  );
}
