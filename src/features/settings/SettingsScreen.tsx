import type { MouseEvent, ReactNode } from "react";
import { Inbox, PenLine, UserRound, Zap } from "lucide-react";
import type { Me } from "@/api/types";
import { ProfileSection } from "@/features/profile/ProfileSection";
import { MailboxesSection } from "./MailboxesSection";
import { SignaturesSection } from "./SignaturesSection";
import { TemplatesSection } from "./TemplatesSection";
import { settingsPath, type SettingsSection } from "./sections";
import "./settings.css";

const NAV: { group: string; items: { section: SettingsSection; label: string; icon: ReactNode }[] }[] = [
  {
    group: "Personal",
    items: [
      { section: "profile", label: "Profile", icon: <UserRound /> },
      { section: "signatures", label: "Signatures", icon: <PenLine /> },
    ],
  },
  {
    group: "E-Board",
    items: [
      { section: "templates", label: "Templates", icon: <Zap /> },
      { section: "mailboxes", label: "Mailboxes", icon: <Inbox /> },
    ],
  },
];

const HEAD: Record<SettingsSection, { title: string; intro: string }> = {
  profile: { title: "Profile", intro: "How you show up in the emails you send and to the rest of the E-Board." },
  signatures: { title: "Signatures", intro: "Only you can use these. Your default signature is added to new emails and replies." },
  templates: { title: "Templates", intro: "Everyone on the E-Board can use, edit and delete these. Add one to an email with the Insert template button." },
  mailboxes: { title: "Mailboxes", intro: "Everyone on the E-Board can read and send from every connected mailbox." },
};

/**
 * Settings shows grouped section navigation beside the open section, and a plain list on phones.
 * The app maps `/settings/:section` to `section` and renders
 * this beside its rail. The two-column layout is Tailwind utilities on design tokens.
 */
export function SettingsScreen({
  me,
  section,
  onNavigate,
}: {
  me: Me;
  section: SettingsSection;
  onNavigate: (section: SettingsSection) => void;
}) {
  const head = HEAD[section];
  const go = (s: SettingsSection) => (e: MouseEvent<HTMLAnchorElement>) => {
    if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey || e.button !== 0) return;
    e.preventDefault();
    onNavigate(s);
  };
  return (
    <div className="flex min-h-full flex-col bg-surface md:flex-row">
      <nav className="set-nav md:w-60 md:shrink-0 md:border-l md:border-line" aria-label="Settings sections">
        <h1 className="set-nav-title">Settings</h1>
        {NAV.map((g) => (
          <div key={g.group} className="set-nav-group">
            <h2 className="set-nav-label" id={`set-nav-${g.group}`}>
              {g.group}
            </h2>
            <ul aria-labelledby={`set-nav-${g.group}`}>
              {g.items.map((i) => (
                <li key={i.section}>
                  <a
                    href={settingsPath(i.section)}
                    className="set-nav-item"
                    aria-current={i.section === section ? "page" : undefined}
                    onClick={go(i.section)}
                  >
                    {i.icon}
                    {i.label}
                  </a>
                </li>
              ))}
            </ul>
          </div>
        ))}
      </nav>
      <section className="set-main min-w-0" aria-labelledby="set-section-title">
        <header className="set-head">
          <h2 id="set-section-title" className="set-title">
            {head.title}
          </h2>
          <p className="set-intro">{head.intro}</p>
        </header>
        {section === "profile" ? (
          <ProfileSection key={me.sub} me={me} />
        ) : section === "signatures" ? (
          <SignaturesSection key={me.sub} />
        ) : section === "templates" ? (
          <TemplatesSection />
        ) : (
          <MailboxesSection me={me} />
        )}
      </section>
    </div>
  );
}
