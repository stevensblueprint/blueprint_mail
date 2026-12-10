/** Settings sections, kept apart from SettingsScreen so the shell can route without loading it. */
export type SettingsSection = "profile" | "signatures" | "templates" | "mailboxes";

export const SETTINGS_SECTIONS: SettingsSection[] = ["profile", "signatures", "templates", "mailboxes"];

export function settingsPath(section: SettingsSection): string {
  return `/settings/${section}`;
}
