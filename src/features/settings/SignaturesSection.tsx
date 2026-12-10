import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Plus } from "lucide-react";
import { api, ApiFailure } from "@/api/client";
import { keys, signaturesQuery } from "@/api/queries";
import type { Signature } from "@/api/types";
import { Button, EmptyState, InlineConfirm, IconButton, MenuContent, MenuItem, MenuRoot, MenuTrigger } from "@/design";
import { errorsFrom, loadError, previewText, SnippetForm, type SnippetValues } from "./parts";

type Editing = { kind: "new" } | { kind: "edit"; signature: Signature } | undefined;

export function SignaturesSection() {
  const qc = useQueryClient();
  const query = useQuery(signaturesQuery());
  const list = query.data;
  // Saving one signature as default clears the old default in the same write; reload to show both.
  const reload = () => qc.invalidateQueries({ queryKey: keys.signatures });
  const [editing, setEditing] = useState<Editing>();
  const [saving, setSaving] = useState(false);
  const [errors, setErrors] = useState<ReturnType<typeof errorsFrom>>({});
  const [deleting, setDeleting] = useState<Signature>();
  /** "More actions" for each row, to return focus to when a delete is cancelled. */
  const triggers = useRef(new Map<string, HTMLButtonElement>());
  const toolbarButton = useRef<HTMLButtonElement>(null);
  /** Delete was chosen in a row's menu: the confirm in the row takes focus, not the menu button. */
  const toConfirm = useRef(false);
  const cancelDelete = () => {
    const id = deleting?.id;
    setDeleting(undefined);
    requestAnimationFrame(() => (id ? triggers.current.get(id)?.focus() : undefined));
  };
  const [deleteBusy, setDeleteBusy] = useState(false);
  const [deleteError, setDeleteError] = useState<string>();
  const [rowError, setRowError] = useState<string>();

  const startEditing = (e: Editing) => {
    setErrors({});
    setEditing(e);
  };

  const save = async (v: SnippetValues) => {
    if (!editing) return;
    setSaving(true);
    setErrors({});
    try {
      const body = { name: v.name, html: v.html, isDefault: v.isDefault };
      if (editing.kind === "new") await api.createSignature(body);
      else await api.updateSignature(editing.signature.id, body);
      await reload();
      setEditing(undefined);
    } catch (err) {
      setErrors(errorsFrom(err, "signature"));
    } finally {
      setSaving(false);
    }
  };

  const makeDefault = async (s: Signature) => {
    setRowError(undefined);
    try {
      await api.updateSignature(s.id, { name: s.name, html: s.html, isDefault: true });
      await reload();
    } catch {
      setRowError(`Couldn’t make “${s.name}” your default. Check your connection and try again.`);
    }
  };

  const confirmDelete = async () => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(undefined);
    try {
      await api.deleteSignature(deleting.id);
    } catch (err) {
      if (!(err instanceof ApiFailure && err.status === 404)) {
        setDeleteError("Couldn’t delete the signature. Check your connection and try again.");
        setDeleteBusy(false);
        return;
      }
    }
    qc.setQueryData<Signature[]>(keys.signatures, (cur) => cur?.filter((s) => s.id !== deleting.id));
    void reload();
    setDeleteBusy(false);
    setDeleting(undefined);
    requestAnimationFrame(() => toolbarButton.current?.focus());
  };

  if (editing) {
    const s = editing.kind === "edit" ? editing.signature : undefined;
    return (
      <div className="set-section-body">
        <h3 className="set-subtitle">{s ? `Edit “${s.name}”` : "New signature"}</h3>
        <SnippetForm
          kind="signature"
          initial={{
            name: s?.name ?? "",
            subject: "",
            html: s?.html ?? "",
            isDefault: s ? s.isDefault : Boolean(list) && !list?.some((x) => x.isDefault),
          }}
          submitLabel={s ? "Save signature" : "Add signature"}
          saving={saving}
          errors={errors}
          onSubmit={(v) => void save(v)}
          onCancel={() => setEditing(undefined)}
        />
      </div>
    );
  }

  return (
    <div className="set-section-body">
      <div className="set-toolbar">
        <Button ref={toolbarButton} variant="quiet" onClick={() => startEditing({ kind: "new" })}>
          <Plus />
          New signature
        </Button>
      </div>
      {rowError ? (
        <p className="bp-notice" data-tone="danger" role="alert">
          {rowError}
        </p>
      ) : null}
      {!list && query.isError ? (
        <p className="bp-notice" data-tone="danger">
          {loadError(query.error)}
        </p>
      ) : !list ? (
        <p className="set-muted">Loading signatures</p>
      ) : list.length === 0 ? (
        <div className="bp-card set-empty">
          <EmptyState title="No signatures yet">Your first signature becomes your default and is added to new emails and replies.</EmptyState>
        </div>
      ) : (
        <ul className="bp-card set-list" aria-label="Your signatures">
          {list.map((s) => (
            <li key={s.id} className="bp-card-row">
              <div>
                <strong className="set-row-title">
                  {s.name}
                  {s.isDefault ? <span className="set-tag">Default</span> : null}
                </strong>
                <span className="set-row-detail">{previewText(s.html)}</span>
              </div>
              <Button variant="ghost" size="sm" onClick={() => startEditing({ kind: "edit", signature: s })} aria-label={`Edit ${s.name}`}>
                Edit
              </Button>
              <MenuRoot>
                <MenuTrigger asChild>
                  <IconButton
                    ref={(el) => {
                      if (el) triggers.current.set(s.id, el);
                      else triggers.current.delete(s.id);
                    }}
                    label={`More actions for ${s.name}`}
                  >
                    <MoreHorizontal />
                  </IconButton>
                </MenuTrigger>
                <MenuContent
                  align="end"
                  onCloseAutoFocus={(e) => {
                    if (!toConfirm.current) return;
                    toConfirm.current = false;
                    e.preventDefault();
                  }}
                >
                  <MenuItem disabled={s.isDefault} onSelect={() => void makeDefault(s)}>
                    {s.isDefault ? "Already your default" : "Make default"}
                  </MenuItem>
                  <MenuItem
                    onSelect={() => {
                      toConfirm.current = true;
                      setDeleteError(undefined);
                      setDeleting(s);
                    }}
                  >
                    Delete
                  </MenuItem>
                </MenuContent>
              </MenuRoot>
              {deleting?.id === s.id ? (
                <InlineConfirm
                  title={`Delete “${deleting.name}”?`}
                  confirmLabel="Delete signature"
                  busy={deleteBusy}
                  busyLabel="Deleting"
                  error={deleteError}
                  onConfirm={() => void confirmDelete()}
                  onCancel={cancelDelete}
                >
                  {deleting.isDefault
                    ? "It’s your default, so new emails won’t have a signature until you choose another. Emails you’ve sent don’t change."
                    : "Emails you’ve sent don’t change. You can’t undo this."}
                </InlineConfirm>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
