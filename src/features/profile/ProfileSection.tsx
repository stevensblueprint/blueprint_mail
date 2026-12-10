import { useId, useMemo, useRef, useState, type FormEvent } from "react";
import { useQuery } from "@tanstack/react-query";
import { signaturesQuery } from "@/api/queries";
import type { Me } from "@/api/types";
import { ApiFailure } from "@/api/client";
import { Button, TextInput } from "@/design";
import { BOOKING_LINK_MAX, checkLink } from "@/features/compose/fillins";
import { checkRole, profileProblem, staleSignatures, useProfileActions } from "./actions";
import { blueprintSignatureRole } from "./signature";
import { NameField, PhotoField, RoleField, SenderPreview } from "./parts";
import "./profile.css";

/** A failed signature update's message: an ended session says so, anything else gives `fallback`. */
function signatureProblem(err: unknown, fallback: string): string {
  return err instanceof ApiFailure && err.status === 401 ? profileProblem(err, "profile") : fallback;
}

/** Settings, Profile: the welcome card's fields, the member's photo, and the signature preview. */
export function ProfileSection({ me }: { me: Me }) {
  const photoTitle = useId();
  const previewTitle = useId();
  const actions = useProfileActions();
  const roleInput = useRef<HTMLInputElement>(null);
  const previewHeading = useRef<HTMLHeadingElement>(null);
  const saved = me.profile.role ?? "";
  const [role, setRole] = useState(saved);
  const [roleError, setRoleError] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState<"role" | "signature" | "sync" | "link">();
  const linkId = useId();
  const linkInput = useRef<HTMLInputElement>(null);
  const savedLink = me.profile.bookingLink ?? "";
  const [link, setLink] = useState(savedLink);
  const [linkError, setLinkError] = useState<string>();
  const signatures = useQuery(signaturesQuery()).data;
  const hasDefault = signatures?.some((s) => s.isDefault);
  const name = me.profile.name || me.name;
  // The role a Blueprint signature still shows when it's older than the saved one (saved before
  // signatures followed the role, or when updating it failed); the default signature's first.
  const staleRole = useMemo(() => {
    const stale = signatures && me.profile.role ? staleSignatures(signatures, { name, role: me.profile.role }) : [];
    return stale[0] ? blueprintSignatureRole(stale[0].html, name) : undefined;
  }, [signatures, name, me.profile.role]);

  const save = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const checked = checkRole(role);
    if ("problem" in checked) {
      setRoleError(checked.problem);
      roleInput.current?.focus();
      return;
    }
    setBusy("role");
    setProblem(undefined);
    setStatus("");
    try {
      const profile = await actions.save({ role: checked.role, ...(me.profile.onboardedAt ? {} : { onboarded: true as const }) });
      const savedRole = profile.role ?? checked.role;
      setRole(savedRole);
      try {
        const updated = await actions.syncSignatureRole({ ...profile, name: profile.name || name, role: savedRole });
        setStatus(updated ? "Role saved. Your signature shows it now." : "Role saved");
      } catch (err) {
        setProblem(signatureProblem(err, "Your role was saved, but your signature wasn’t updated. Reload the page to try again."));
      }
    } catch (err) {
      setProblem(profileProblem(err, "profile"));
    } finally {
      setBusy(undefined);
    }
  };

  /** Brings a Blueprint signature that shows an older role up to date. */
  const syncSignature = async () => {
    if (!me.profile.role || busy) return;
    setBusy("sync");
    setProblem(undefined);
    setStatus("");
    try {
      await actions.syncSignatureRole({ ...me.profile, name, role: me.profile.role });
      setStatus("Signature updated");
      // The notice and its button go away, so focus moves to the preview they sat under.
      previewHeading.current?.focus();
    } catch (err) {
      setProblem(signatureProblem(err, "The signature wasn’t updated. Check your connection and try again."));
    } finally {
      setBusy(undefined);
    }
  };

  const addSignature = async () => {
    if (!me.profile.role) return;
    setBusy("signature");
    setProblem(undefined);
    setStatus("");
    try {
      await actions.ensureSignature({ ...me.profile, role: me.profile.role });
      setStatus("Signature added");
    } catch {
      setProblem("The signature wasn’t added. Check your connection and try again.");
    } finally {
      setBusy(undefined);
    }
  };

  const unchanged = role.replace(/\s+/g, " ").trim() === saved;

  /** Saves the booking link, or removes it when the field is empty. */
  const saveLink = async (e: FormEvent) => {
    e.preventDefault();
    let next: string | null = null;
    if (link.trim()) {
      const checked = checkLink(link);
      if ("problem" in checked) {
        setLinkError(checked.problem);
        linkInput.current?.focus();
        return;
      }
      next = checked.link;
    }
    setBusy("link");
    setProblem(undefined);
    setStatus("");
    try {
      const profile = await actions.save({ bookingLink: next });
      setLink(profile.bookingLink ?? "");
      setStatus(next ? "Booking link saved" : "Booking link removed");
    } catch (err) {
      if (err instanceof ApiFailure && err.code === "invalid") setLinkError(err.message);
      else setProblem(profileProblem(err, "profile"));
    } finally {
      setBusy(undefined);
    }
  };
  const linkUnchanged = link.trim() === savedLink;

  return (
    <div className="set-section-body">
      <form className="bp-card prf-settings" onSubmit={(e) => void save(e)} noValidate aria-label="Name and role">
        <NameField name={me.profile.name || me.name} />
        <RoleField
          inputRef={roleInput}
          value={role}
          error={roleError}
          hint="Shown under your name in your signature."
          onChange={(v) => {
            setRole(v);
            setStatus("");
            if (roleError) setRoleError(undefined);
          }}
        />
        <div className="set-actions" data-align="start">
          <Button variant="primary" type="submit" disabled={Boolean(busy) || unchanged}>
            {busy === "role" ? "Saving" : "Save role"}
          </Button>
        </div>
      </form>

      <form className="bp-card prf-settings" onSubmit={(e) => void saveLink(e)} noValidate aria-label="Booking link">
        <div className="bp-field">
          <label htmlFor={linkId}>
            Booking link <span className="prf-optional">(optional)</span>
          </label>
          <TextInput
            ref={linkInput}
            id={linkId}
            type="url"
            inputMode="url"
            value={link}
            placeholder="https://cal.example.com/your-name"
            maxLength={BOOKING_LINK_MAX}
            autoComplete="url"
            spellCheck={false}
            aria-invalid={linkError ? true : undefined}
            aria-describedby={linkError ? `${linkId}-error` : `${linkId}-hint`}
            onChange={(e) => {
              setLink(e.target.value);
              setStatus("");
              setLinkError(undefined);
            }}
          />
          {linkError ? (
            <p id={`${linkId}-error`} data-error>
              {linkError}
            </p>
          ) : (
            <p id={`${linkId}-hint`}>Where people book a time with you. Templates suggest it for [link].</p>
          )}
        </div>
        <div className="set-actions" data-align="start">
          <Button variant="primary" type="submit" disabled={Boolean(busy) || linkUnchanged}>
            {busy === "link" ? "Saving" : link.trim() || !savedLink ? "Save link" : "Remove link"}
          </Button>
        </div>
      </form>

      <section className="bp-card prf-settings" aria-labelledby={photoTitle}>
        <h3 id={photoTitle} className="prf-section-title">
          Your photo
        </h3>
        <PhotoField me={me} removable />
      </section>

      <section className="prf-settings-preview" aria-labelledby={previewTitle}>
        <h3 id={previewTitle} ref={previewHeading} tabIndex={-1} className="bp-visually-hidden">
          Signature preview
        </h3>
        <SenderPreview me={me} role={role} />
        {staleRole !== undefined && unchanged && busy !== "role" ? (
          <p className="bp-notice">
            Your signature still says “{staleRole}”.
            <Button size="sm" onClick={() => void syncSignature()} disabled={Boolean(busy)}>
              {busy === "sync" ? "Updating" : "Update signature"}
            </Button>
          </p>
        ) : null}
        {signatures && !hasDefault && me.profile.role ? (
          <div className="set-actions" data-align="start">
            <Button onClick={() => void addSignature()} disabled={Boolean(busy)}>
              {busy === "signature" ? "Adding" : "Use as my default signature"}
            </Button>
          </div>
        ) : null}
      </section>

      {problem ? (
        <p className="bp-notice" data-tone="danger" role="alert">
          {problem}
        </p>
      ) : null}
      <span className="bp-visually-hidden" role="status">
        {status}
      </span>
    </div>
  );
}
