import { useRef, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { MoreHorizontal, Plus } from "lucide-react";
import { afterTemplate, afterTemplateDeleted } from "@/api/cache";
import { api, ApiFailure } from "@/api/client";
import { templatesQuery } from "@/api/queries";
import type { Template } from "@/api/types";
import { Button, EmptyState, InlineConfirm, IconButton, MenuContent, MenuItem, MenuRoot, MenuTrigger } from "@/design";
import { ago, loadError } from "./parts";
import { conflictOf, TemplateEditor } from "./TemplateEditor";

type Editing = { kind: "new" } | { kind: "edit"; base: Template } | undefined;

/** Team-wide templates. Edits carry the version they started from; a 409 shows who changed it. */
export function TemplatesSection() {
  const qc = useQueryClient();
  const query = useQuery(templatesQuery());
  const list = query.data;
  const [editing, setEditing] = useState<Editing>();
  const [deleting, setDeleting] = useState<Template>();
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
  /** Someone changed the template after the dialog opened: the button then says "Delete anyway". */
  const [deleteConflict, setDeleteConflict] = useState(false);

  const confirmDelete = async (version: number) => {
    if (!deleting) return;
    setDeleteBusy(true);
    setDeleteError(undefined);
    setDeleteConflict(false);
    try {
      await api.deleteTemplate(deleting.id, version);
    } catch (err) {
      const theirs = conflictOf(err);
      if (theirs) {
        afterTemplate(qc, theirs);
        setDeleting(theirs);
        setDeleteError(`${theirs.updatedBy.name} changed this template ${ago(theirs.updatedAt)}. Delete it anyway?`);
        setDeleteConflict(true);
        setDeleteBusy(false);
        return;
      }
      if (!(err instanceof ApiFailure && err.status === 404)) {
        setDeleteError("Couldn’t delete the template. Check your connection and try again.");
        setDeleteBusy(false);
        return;
      }
    }
    afterTemplateDeleted(qc, deleting.id);
    setDeleteBusy(false);
    setDeleting(undefined);
    requestAnimationFrame(() => toolbarButton.current?.focus());
  };

  if (editing) {
    const base = editing.kind === "edit" ? editing.base : undefined;
    return (
      <div className="set-section-body">
        <h3 className="set-subtitle">{base ? `Edit “${base.name}”` : "New template"}</h3>
        <TemplateEditor key={base?.id ?? "new"} base={base} onSaved={() => setEditing(undefined)} onCancel={() => setEditing(undefined)} />
      </div>
    );
  }

  return (
    <div className="set-section-body">
      <div className="set-toolbar">
        <Button ref={toolbarButton} variant="quiet" onClick={() => setEditing({ kind: "new" })}>
          <Plus />
          New template
        </Button>
      </div>
      {!list && query.isError ? (
        <p className="bp-notice" data-tone="danger">
          {loadError(query.error)}
        </p>
      ) : !list ? (
        <p className="set-muted">Loading templates</p>
      ) : list.length === 0 ? (
        <div className="bp-card set-empty">
          <EmptyState title="No templates yet">Save text the E-Board sends often, then insert it while you write.</EmptyState>
        </div>
      ) : (
        <ul className="bp-card set-list" aria-label="E-Board templates">
          {list.map((t) => (
            <li key={t.id} className="bp-card-row">
              <div>
                <strong className="set-row-title">{t.name}</strong>
                {t.subject ? <span className="set-row-detail set-row-subject">{t.subject}</span> : null}
                {t.starter ? (
                  <span className="set-row-detail">Starter template. Fill in the parts in [brackets] before you send.</span>
                ) : (
                  <span className="set-row-detail">
                    Edited by {t.updatedBy.name}, {ago(t.updatedAt)}
                  </span>
                )}
              </div>
              <Button variant="ghost" size="sm" onClick={() => setEditing({ kind: "edit", base: t })} aria-label={`Edit ${t.name}`}>
                Edit
              </Button>
              <MenuRoot>
                <MenuTrigger asChild>
                  <IconButton
                    ref={(el) => {
                      if (el) triggers.current.set(t.id, el);
                      else triggers.current.delete(t.id);
                    }}
                    label={`More actions for ${t.name}`}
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
                  <MenuItem
                    onSelect={() => {
                      toConfirm.current = true;
                      setDeleteError(undefined);
                      setDeleteConflict(false);
                      setDeleting(t);
                    }}
                  >
                    Delete
                  </MenuItem>
                </MenuContent>
              </MenuRoot>
              {deleting?.id === t.id ? (
                <InlineConfirm
                  title={`Delete “${deleting.name}”?`}
                  confirmLabel={deleteConflict ? "Delete anyway" : "Delete template"}
                  busy={deleteBusy}
                  busyLabel="Deleting"
                  error={deleteError}
                  onConfirm={() => void confirmDelete(deleting.version)}
                  onCancel={cancelDelete}
                >
                  This deletes it for everyone on the E-Board. Emails already sent don’t change. You can’t undo this.
                </InlineConfirm>
              ) : null}
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
