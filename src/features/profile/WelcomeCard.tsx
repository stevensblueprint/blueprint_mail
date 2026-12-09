import { useEffect, useId, useRef, useState, type FormEvent } from "react";
import type { Me } from "@/api/types";
import { Button } from "@/design";
import { checkRole, profileProblem, useProfileActions } from "./actions";
import { NameField, PhotoField, RoleField, SenderPreview } from "./parts";
import "./profile.css";

/**
 * The first sign-in card: name, role, an optional photo, and a preview of what recipients see.
 * It sits in the page (the reading area, or above the list on a phone), so the inbox stays usable.
 * Finish saves the role, adds the Blueprint signature as the default when the member has none,
 * and only then marks the card done, so a failed signature leaves it in place to try again. Skip
 * only marks it done.
 */
export function WelcomeCard({ me, autoFocus = true, onClose }: { me: Me; autoFocus?: boolean; onClose: () => void }) {
  const titleId = useId();
  const textId = useId();
  const actions = useProfileActions();
  const roleInput = useRef<HTMLInputElement>(null);
  const [role, setRole] = useState(me.profile.role ?? "");
  const [roleError, setRoleError] = useState<string>();
  const [problem, setProblem] = useState<string>();
  const [busy, setBusy] = useState<"finish" | "skip">();
  const onboarded = Boolean(me.profile.onboardedAt);

  useEffect(() => {
    if (autoFocus) roleInput.current?.focus({ preventScroll: true });
  }, [autoFocus]);

  const finish = async (e: FormEvent) => {
    e.preventDefault();
    if (busy) return;
    const checked = checkRole(role);
    if ("problem" in checked) {
      setRoleError(checked.problem);
      roleInput.current?.focus();
      return;
    }
    setBusy("finish");
    setProblem(undefined);
    try {
      // The role first, then the signature, and only then "done": a member whose signature
      // wasn't added still has the card (now and after a reload) to finish it with.
      const profile = await actions.save({ role: checked.role });
      try {
        await actions.ensureSignature({ ...profile, role: profile.role ?? checked.role });
      } catch {
        setProblem("Your role is saved, but your signature wasn’t added. Choose Finish to try again.");
        return;
      }
      if (!onboarded) await actions.save({ onboarded: true });
      onClose();
    } catch (err) {
      setProblem(profileProblem(err, "profile"));
    } finally {
      setBusy(undefined);
    }
  };

  const skip = async () => {
    if (busy) return;
    if (onboarded) return onClose();
    setBusy("skip");
    setProblem(undefined);
    try {
      await actions.save({ onboarded: true });
      onClose();
    } catch (err) {
      setProblem(profileProblem(err, "profile"));
    } finally {
      setBusy(undefined);
    }
  };

  return (
    <section className="prf-card" aria-labelledby={titleId} aria-describedby={textId}>
      <header className="prf-card-head">
        <h2 id={titleId} className="prf-card-title">
          {onboarded ? "Add your role" : "Welcome to Blueprint Mail"}
        </h2>
        <p id={textId} className="prf-card-text">
          Add your role so recipients know who’s writing. You can change it later in Settings.
        </p>
      </header>
      <form className="prf-card-form" onSubmit={(e) => void finish(e)} noValidate>
        <div className="prf-card-fields">
          <NameField name={me.profile.name || me.name} />
          <RoleField
            inputRef={roleInput}
            value={role}
            error={roleError}
            onChange={(v) => {
              setRole(v);
              if (roleError) setRoleError(undefined);
            }}
          />
          <div className="bp-field">
            <span className="prf-field-label" id={`${titleId}-photo`}>
              Photo <span className="prf-optional">(optional)</span>
            </span>
            <div role="group" aria-labelledby={`${titleId}-photo`}>
              <PhotoField me={me} />
            </div>
          </div>
        </div>
        <SenderPreview me={me} role={role} />
        {problem ? (
          <p className="bp-notice" data-tone="danger" role="alert">
            {problem}
          </p>
        ) : null}
        <div className="prf-card-actions">
          <Button variant="ghost" onClick={() => void skip()} disabled={Boolean(busy)}>
            {busy === "skip" ? "Saving" : onboarded ? "Not now" : "Skip for now"}
          </Button>
          <Button variant="primary" type="submit" disabled={Boolean(busy)}>
            {busy === "finish" ? "Saving" : "Finish"}
          </Button>
        </div>
      </form>
    </section>
  );
}
