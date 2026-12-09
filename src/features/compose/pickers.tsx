import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { PenLine, Zap } from "lucide-react";
import { templatesQuery } from "@/api/queries";
import type { Signature, Template } from "@/api/types";
import {
  IconButton,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
  OptionText,
  SearchablePicker,
} from "@/design";
import { loadError } from "@/features/settings/parts";
import { TemplateEditor } from "@/features/settings/TemplateEditor";

/**
 * Inserts a team template. Each row's Edit opens that template's editor right in the picker, the
 * same form as Settings > Templates; the email being written stays as it is underneath.
 */
export function TemplatePicker({ onPick, disabled }: { onPick: (t: Template) => void; disabled?: boolean }) {
  const templates = useQuery(templatesQuery());
  const [editing, setEditing] = useState<Template>();
  const list = templates.data;
  const note =
    !list && templates.isError ? (
      loadError(templates.error)
    ) : !list ? (
      "Loading templates"
    ) : list.length === 0 ? (
      <>
        <strong>No templates yet</strong>
        <span>Add one in Settings, under Templates.</span>
      </>
    ) : undefined;
  return (
    <SearchablePicker
      trigger={
        <IconButton label="Insert template" disabled={disabled}>
          <Zap />
        </IconButton>
      }
      label="Templates"
      searchLabel="Search templates"
      items={list ?? []}
      itemKey={(t) => t.id}
      itemText={(t) => `${t.name} ${t.subject ?? ""}`}
      renderItem={(t) => <OptionText name={t.name} detail={t.subject} />}
      onPick={onPick}
      action={{ text: "Edit", label: (t) => `Edit ${t.name}`, onSelect: setEditing }}
      panel={
        editing ? (
          <div className="cmp-tpl-edit">
            <div className="cmp-tpl-edit-head">
              <h2 className="cmp-tpl-edit-title">Edit “{editing.name}”</h2>
              <p className="cmp-tpl-edit-text">Changes reach everyone on the E-Board. Your email stays as it is.</p>
            </div>
            <TemplateEditor key={editing.id} base={editing} onSaved={() => setEditing(undefined)} onCancel={() => setEditing(undefined)} />
          </div>
        ) : undefined
      }
      onPanelDismiss={() => setEditing(undefined)}
      onOpenChange={(open) => {
        if (!open) setEditing(undefined);
      }}
      note={note}
    />
  );
}

/** Chooses which of the member's signatures goes below the message, or none. */
export function SignatureMenu({
  signatures,
  value,
  onChange,
  disabled,
}: {
  signatures: Signature[] | undefined;
  /** Selected id, or "" for no signature. */
  value: string;
  onChange: (id: string) => void;
  disabled?: boolean;
}) {
  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <IconButton label="Choose signature" disabled={disabled}>
          <PenLine />
        </IconButton>
      </MenuTrigger>
      <MenuContent label="Signature">
        <MenuLabel>Signature</MenuLabel>
        <MenuRadioGroup value={value} onChange={onChange}>
          {(signatures ?? []).map((s) => (
            <MenuRadioItem key={s.id} value={s.id} hint={s.isDefault ? "Default" : undefined}>
              {s.name}
            </MenuRadioItem>
          ))}
          {signatures && signatures.length ? <MenuSeparator /> : null}
          <MenuRadioItem value="">No signature</MenuRadioItem>
        </MenuRadioGroup>
      </MenuContent>
    </MenuRoot>
  );
}
