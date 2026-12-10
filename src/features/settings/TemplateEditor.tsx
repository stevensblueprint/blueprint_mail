import { useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import { afterTemplate } from "@/api/cache";
import { api, ApiFailure } from "@/api/client";
import type { Template } from "@/api/types";
import { Button } from "@/design";
import { ago, errorsFrom, HtmlPreview, SnippetForm, type SnippetValues } from "./parts";
import "./settings.css";

/** The server's copy of a template from a 409, if that is what the error carries. */
export function conflictOf(err: unknown): Template | undefined {
  const current = err instanceof ApiFailure && err.code === "conflict" ? err.current : undefined;
  return current && "html" in current ? current : undefined;
}

/**
 * Adds a team template, or edits `base`. An edit carries the version it started from; if someone
 * saved in between, it shows their version and lets the member keep theirs or switch.
 */
export function TemplateEditor({
  base,
  initial,
  onSaved,
  onCancel,
}: {
  base?: Template;
  /** Starting text for a new template, such as the email being written. */
  initial?: Partial<SnippetValues>;
  onSaved: (template: Template) => void;
  onCancel: () => void;
}) {
  const qc = useQueryClient();
  const [current, setCurrent] = useState(base);
  const [formKey, setFormKey] = useState(0);
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<ReturnType<typeof errorsFrom>>({});
  const [conflict, setConflict] = useState<{ theirs: Template; mine: SnippetValues }>();

  const save = async (v: SnippetValues, expectedVersion?: number) => {
    setSaving(true);
    setErrors({});
    const body = { name: v.name, html: v.html, ...(v.subject ? { subject: v.subject } : {}) };
    try {
      const saved = current
        ? await api.updateTemplate(current.id, { ...body, expectedVersion: expectedVersion ?? current.version })
        : await api.createTemplate(body);
      afterTemplate(qc, saved);
      setConflict(undefined);
      onSaved(saved);
    } catch (err) {
      const theirs = conflictOf(err);
      if (theirs && current) {
        afterTemplate(qc, theirs);
        setConflict({ theirs, mine: v });
      } else if (err instanceof ApiFailure && err.status === 404) {
        setErrors({ form: "Someone deleted this template while you were editing. Copy your text, then add it as a new template." });
      } else {
        setErrors(errorsFrom(err, "template"));
      }
    } finally {
      setSaving(false);
    }
  };

  const conflictNotice = conflict ? (
    <div className="set-conflict" role="alert">
      <p>
        <strong>{conflict.theirs.updatedBy.name} changed this template</strong> {ago(conflict.theirs.updatedAt)} while you were editing.
        Save yours over it, or switch to theirs and lose your edits.
      </p>
      <div className="set-conflict-theirs">
        <span className="set-row-title">{conflict.theirs.name}</span>
        {conflict.theirs.subject ? <span className="set-row-detail">Subject: {conflict.theirs.subject}</span> : null}
        <HtmlPreview html={conflict.theirs.html} label={`${conflict.theirs.updatedBy.name}'s version`} />
      </div>
      <div className="set-actions" data-align="start">
        <Button
          variant="secondary"
          onClick={() => {
            setCurrent(conflict.theirs);
            setConflict(undefined);
            setFormKey((k) => k + 1);
          }}
        >
          Switch to their version
        </Button>
        <Button variant="secondary" disabled={saving} onClick={() => void save(conflict.mine, conflict.theirs.version)}>
          Save my version
        </Button>
      </div>
    </div>
  ) : null;

  return (
    <SnippetForm
      key={formKey}
      kind="template"
      initial={{
        name: current?.name ?? initial?.name ?? "",
        subject: current?.subject ?? initial?.subject ?? "",
        html: current?.html ?? initial?.html ?? "",
        isDefault: false,
      }}
      submitLabel={base ? "Save template" : "Add template"}
      saving={saving}
      errors={errors}
      above={conflictNotice}
      onSubmit={(v) => void save(v)}
      onCancel={onCancel}
    />
  );
}
