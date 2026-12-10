import { useState, type ReactNode } from "react";
import { AlertTriangle, ImageOff, Info, PenLine, Reply, Search, Trash2, Zap } from "lucide-react";
import type { AuditEntry, ConversationStatus, ConversationSummary, ConversationView, MailboxSummary } from "@/api/types";
import {
  ActivityStrip,
  Avatar,
  BrandLockup,
  BrandMark,
  Button,
  ByteArt,
  Chip,
  ChipRow,
  FieldRow,
  MailboxChip,
  MenuContent,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuTrigger,
  OptionText,
  SearchablePicker,
  ConnectionState,
  ConversationRow,
  EmptyState,
  EventLine,
  Field,
  IconButton,
  Kbd,
  MailboxDot,
  MenuItem,
  Properties,
  SearchField,
  SectionHeader,
  Segmented,
  SettingsGroup,
  SplitButton,
  StatusButton,
  StatusGlyph,
  StatusLabel,
  TextInput,
  Timeline,
  ViewTabs,
  InlineConfirm,
} from "@/design";
import type { Counts } from "@/app/counts";
import { PageState } from "@/app/PageState";
import { DAY_LABEL, groupByDay } from "@/lib/format";
import type { SidebarStyle } from "@/app/preferences";
import { Sidebar } from "@/app/Sidebar";
import { documentTitle, useDocumentTitle } from "@/app/title";
import "./specimen.css";

// Fictional sample data. Fixed dates keep the page the same on every load.
const NOW = Date.parse("2026-12-08T17:00:00Z");
const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();

const MAILBOXES: MailboxSummary[] = [
  { id: "hello", provider: "ses", address: "hello@blueprint.example.org", displayName: "Blueprint", status: "active", canSend: true },
  { id: "npo", provider: "ses", address: "npo@blueprint.example.org", displayName: "Blueprint", status: "active", canSend: true },
  { id: "sponsor", provider: "ses", address: "sponsor@blueprint.example.org", displayName: "Blueprint", status: "active", canSend: true },
  { id: "design", provider: "ses", address: "design@blueprint.example.org", displayName: "Blueprint Design", status: "active", canSend: true },
  {
    id: "team",
    provider: "gmail",
    address: "blueprint.team@example.com",
    displayName: "Blueprint",
    status: "not_connected",
    statusDetail: "Waiting for Google authorization.",
    canSend: false,
  },
];

const COUNTS: Counts = {
  all: { total: 14, unread: 3, needsResponse: 4, truncated: false },
  byMailbox: {
    hello: { total: 6, unread: 2, needsResponse: 2, truncated: false },
    npo: { total: 4, unread: 1, needsResponse: 1, truncated: false },
    sponsor: { total: 3, unread: 0, needsResponse: 1, truncated: false },
    design: { total: 1, unread: 0, needsResponse: 0, truncated: false },
  },
  truncated: false,
};

const PRIYA = { address: "priya@northsidepantry.example.org", name: "Priya Raman" };
const TEMPLATES = [
  { id: "t1", name: "Project intake: next steps", detail: "Next steps for your project with Blueprint" },
  { id: "t2", name: "Sponsor thank-you", detail: "Thank you for supporting Blueprint" },
  { id: "t3", name: "Design review slots", detail: "Pick a time for your design review" },
];
const MARCUS = { address: "marcus@lumenworks.example.com", name: "Marcus Lee" };

const base: Omit<ConversationSummary, "id" | "subject" | "participants" | "snippet" | "mailboxId"> = {
  lastActivityAt: at(12),
  lastDirection: "inbound",
  messageCount: 1,
  status: "needs_response",
  unread: false,
  version: 1,
  flags: [],
};

const ROWS: { label: string; c: ConversationSummary; selected?: boolean; query?: string }[] = [
  {
    label: "Unread",
    c: {
      ...base,
      mailboxId: "hello",
      id: "s1",
      subject: "Volunteer scheduling app for Northside Food Pantry",
      participants: [PRIYA],
      snippet: "We run a pantry with about 60 volunteers and track shifts in a spreadsheet that keeps breaking.",
      unread: true,
    },
  },
  {
    label: "Selected",
    selected: true,
    c: {
      ...base,
      mailboxId: "sponsor",
      id: "s2",
      subject: "Spring showcase sponsorship",
      participants: [MARCUS, { address: "events@lumenworks.example.com", name: "Lumenworks Events" }],
      snippet: "Thanks for the tiers. We would like the Builder level and a table at the showcase.",
      lastActivityAt: at(190),
      lastDirection: "outbound",
      messageCount: 3,
      status: "waiting",
    },
  },
  {
    label: "Flagged as spam",
    c: {
      ...base,
      mailboxId: "design",
      id: "s3",
      subject: "Your domain expires today",
      participants: [{ address: "renewals@domain-alerts.example.com", name: "Domain Alerts" }],
      snippet: "Renew now to keep your site online.",
      lastActivityAt: at(60 * 26),
      flags: ["spam"],
    },
  },
  {
    label: "Search hit for \"pantry\"",
    query: "pantry",
    c: {
      ...base,
      mailboxId: "npo",
      id: "s4",
      subject: "Pantry intake form follow-up",
      participants: [PRIYA],
      snippet: "Attached is the pantry intake form we use at the front desk today.",
      lastActivityAt: at(60 * 24 * 3),
      status: "resolved",
      messageCount: 4,
    },
  },
];

const HISTORY: AuditEntry[] = [
  { at: at(60 * 5), actor: { sub: "system", name: "Blueprint Mail" }, action: "ingested" },
  { at: at(60 * 3), actor: { sub: "local-alice", name: "Alice Ng" }, action: "replied" },
  { at: at(60 * 2), actor: { sub: "local-bob", name: "Bob Ruiz" }, action: "status_changed", detail: "needs_response → waiting" },
  { at: at(30), actor: { sub: "local-dana", name: "Dana Park" }, action: "send_unknown" },
];

const SWATCHES: { group: string; tokens: { name: string; role: string }[] }[] = [
  {
    group: "Brand",
    tokens: [
      { name: "--bp-blue", role: "Marks, bars, unread dot" },
      { name: "--bp-blue-light", role: "Brand tint" },
      { name: "--bp-ink", role: "Primary text" },
      { name: "--bp-field", role: "Blue field: sign-in and full-page states (white text 5.4:1)" },
      { name: "--bp-frame-ground", role: "Phone ground behind the list and settings sheets" },
    ],
  },
  {
    group: "Mailboxes (sidebar dot, row dot in All mailboxes, team avatar ring)",
    tokens: [
      { name: "--bp-mb-hello", role: "hello" },
      { name: "--bp-mb-npo", role: "npo" },
      { name: "--bp-mb-sponsor", role: "sponsor" },
      { name: "--bp-mb-design", role: "design" },
    ],
  },
  {
    group: "Avatar tint inks",
    tokens: [1, 2, 3, 4, 5, 6, 7, 8].map((n) => ({ name: `--bp-tint-${n}-ink`, role: `Initials on --bp-tint-${n}` })),
  },
  {
    group: "Text and action",
    tokens: [
      { name: "--bp-ink-2", role: "Secondary text" },
      { name: "--bp-muted", role: "Meta, counts, ages" },
      { name: "--bp-placeholder", role: "Placeholders only" },
      { name: "--bp-accent-ink", role: "Links, unread count" },
      { name: "--bp-action", role: "Primary button" },
      { name: "--bp-danger", role: "Errors, spam" },
    ],
  },
  {
    group: "Status",
    tokens: [
      { name: "--bp-needs", role: "Needs response glyph" },
      { name: "--bp-needs-ink", role: "Needs response text" },
      { name: "--bp-waiting-ink", role: "Waiting text" },
      { name: "--bp-resolved", role: "Resolved glyph" },
      { name: "--bp-resolved-ink", role: "Resolved text" },
    ],
  },
  {
    group: "Mailboxes",
    tokens: [
      { name: "--bp-mb-hello", role: "hello" },
      { name: "--bp-mb-npo", role: "npo" },
      { name: "--bp-mb-sponsor", role: "sponsor" },
      { name: "--bp-mb-design", role: "design" },
      { name: "--bp-mb-other", role: "Any other mailbox" },
    ],
  },
  {
    group: "Surfaces and lines",
    tokens: [
      { name: "--bp-ground", role: "Page ground" },
      { name: "--bp-surface", role: "Panels" },
      { name: "--bp-sunk", role: "Inputs, tabs" },
      { name: "--bp-hover", role: "Hover" },
      { name: "--bp-selected", role: "Tag tint, text selection, white-button hover on blue" },
      { name: "--bp-line", role: "Hairlines" },
      { name: "--bp-line-strong", role: "Control borders" },
      { name: "--bp-mark", role: "Search hit" },
    ],
  },
];

/** WCAG relative luminance of #rrggbb. */
function luminance(hex: string): number | undefined {
  const m = /^#([0-9a-f]{6})$/i.exec(hex.trim());
  if (!m) return undefined;
  const n = Number.parseInt(m[1]!, 16);
  const ch = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((v) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * ch[0]! + 0.7152 * ch[1]! + 0.0722 * ch[2]!;
}

function contrast(a: string, b: string): string {
  const la = luminance(a);
  const lb = luminance(b);
  if (la === undefined || lb === undefined) return "n/a";
  const [hi, lo] = la > lb ? [la, lb] : [lb, la];
  return `${((hi + 0.05) / (lo + 0.05)).toFixed(1)}:1`;
}

/** Reads token values from the live stylesheet, so the page shows what the app actually uses. */
function useTokenValues(): Record<string, string> {
  // The stylesheet has loaded by the time this lazy page renders, so read it once, up front.
  const [values] = useState<Record<string, string>>(() => {
    const style = getComputedStyle(document.documentElement);
    const names = [...SWATCHES.flatMap((g) => g.tokens.map((t) => t.name)), "--bp-ground", "--bp-surface"];
    return Object.fromEntries(names.map((n) => [n, style.getPropertyValue(n).trim()]));
  });
  return values;
}

function Section({ id, title, children }: { id: string; title: string; children: ReactNode }) {
  return (
    <section className="spec-section" aria-labelledby={id}>
      <h2 id={id}>{title}</h2>
      {children}
    </section>
  );
}

function Specimen({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="spec-item">
      <div className="spec-item-body">{children}</div>
      <p className="spec-caption">{label}</p>
    </div>
  );
}

/** People for the avatar tints: each keeps one tint wherever they appear. */
const PEOPLE = [
  PRIYA,
  MARCUS,
  { address: "rosa@riversidetutoring.example.org", name: "Rosa Delgado" },
  { address: "theo@hobokenmakers.example.org", name: "Theo Brandt" },
  { address: "mina@lanternarts.example.org", name: "Mina Okafor" },
  { address: "aleksandra.wisniewska-kowalczyk@quarrysoftware.example.com", name: "Aleksandra Wisniewska-Kowalczyk" },
  { address: "careers@stevens.example.edu", name: "Stevens Career Center" },
  { address: "jo@example.org", name: "Jo" },
  { address: "dana@example.org", name: "Dana Park" },
  { address: "kai.nakamura@example.com", name: "Kai Nakamura" },
];

/** Rows across three days, for the Today / Yesterday / Earlier sections (times fixed to NOW). */
const DAY_ROWS: ConversationSummary[] = [
  { ...base, mailboxId: "npo", id: "d1", lastActivityAt: at(9), subject: "Tutor matching site for Riverside Tutoring", participants: [PEOPLE[2]!], snippet: "We match about 120 high school tutors with middle school students every semester.", unread: true },
  { ...base, mailboxId: "design", id: "d2", lastActivityAt: at(95), status: "waiting", subject: "Brand refresh feedback round 2", participants: [PEOPLE[4]!], snippet: "The board liked option B the most, especially the lantern mark." },
  { ...base, mailboxId: "sponsor", id: "d3", lastActivityAt: at(60 * 24 + 40), subject: "Re: Spring showcase sponsorship, logo files and invoice details", participants: [PEOPLE[5]!], snippet: "Attaching our logo pack and the PO number for the Gold tier.", messageCount: 3 },
  { ...base, mailboxId: "hello", id: "d4", lastActivityAt: at(60 * 24 * 5), status: "resolved", subject: "Employer night table request confirmed", participants: [PEOPLE[6]!], snippet: "Your table for the spring employer night is confirmed for March 4." },
];

const TYPE: { token: string; px: number; use: string; sample: string }[] = [
  { token: "--bp-text-xl", px: 22, use: "Conversation subject", sample: "Volunteer scheduling app for Northside Food Pantry" },
  { token: "--bp-text-lg", px: 18, use: "Pane titles", sample: "All mailboxes" },
  { token: "--bp-text-md", px: 15, use: "Message body", sample: "We run a pantry with about 60 volunteers." },
  { token: "--bp-text-sm", px: 14, use: "Rows, controls, body", sample: "Spring showcase sponsorship" },
  { token: "--bp-text-xs", px: 13, use: "Meta, counts, ages", sample: "3h · 2 unread of 6" },
];

export default function DesignSpecimen() {
  const tokens = useTokenValues();
  const [view, setView] = useState<ConversationView>("all");
  const [density, setDensity] = useState<"comfortable" | "compact">("comfortable");
  const [scope, setScope] = useState("hello");
  const [railView, setRailView] = useState<ConversationView>("all");
  const [status, setStatus] = useState<ConversationStatus>("needs_response");
  const [from, setFrom] = useState("hello");
  const [picked, setPicked] = useState<string>();
  const [signature, setSignature] = useState("sig-board");
  const [confirming, setConfirming] = useState(false);
  const white = tokens["--bp-surface"] ?? "#ffffff";
  const ground = tokens["--bp-ground"] ?? "";

  const sidebarProps = {
    canToggle: false,
    onToggleCollapsed: () => undefined,
    mailboxes: MAILBOXES,
    counts: COUNTS,
    scope,
    onScope: setScope,
    view: railView,
    onView: setRailView,
    account: { name: "Alice Ng", email: "alice@blueprint.example.org" },
    onSidebarStyle: (_style: SidebarStyle) => undefined,
  };

  useDocumentTitle(documentTitle("Design system"));
  return (
    <div className="spec">
      <header className="spec-header">
        <h1>Blueprint Mail design system</h1>
        <p>
          The tokens and components Blueprint Mail is built from. The app’s own code renders everything below.
        </p>
      </header>

      <Section id="spec-brand" title="Brand">
        <p className="spec-lede">
          The app fills the window, with a light sidebar under the dark lockup; on a phone the list is a white sheet on a pale blue ground. Sign-in and every
          other full-page state use the website’s blue field with the white lockup and the duck. Byte marks empty lists and
          panes. Both mascots move slowly (Byte floats, its tail ripples, its droplet drifts and it blinks; the duck walks
          its island) and stand still when the system asks for reduced motion.
        </p>
        <div className="spec-grid spec-grid-wide">
          <Specimen label="Lockup in the sidebar: wordmark 109 x 22, Mail on its baseline, the rule centred on the lowercase letters">
            <BrandLockup />
          </Specimen>
          <Specimen label="White lockup and mark on the blue field (full-page states, loading)">
            <div className="spec-field">
              <BrandLockup tone="white" />
              <BrandMark tone="white" label="Blueprint Mail" />
            </div>
          </Specimen>
          <Specimen label="Mark: 26 (collapsed sidebar, phone header); favicon 32">
            <BrandMark label="Blueprint Mail" />
            <img src="/favicon-32.png" width={32} height={32} alt="Favicon" />
          </Specimen>
          <Specimen label="Byte in an empty list or pane">
            <div className="spec-block spec-panel">
              <EmptyState title="No conversation open" art={<ByteArt size={96} />}>
                Choose one from the list, or use j and k to move and Enter to open.
              </EmptyState>
            </div>
          </Specimen>
          <Specimen label="Byte when a search finds nothing">
            <div className="spec-block spec-panel">
              <EmptyState title="No results for “zebra crossing”" art={<ByteArt size={80} />} action={<Button>Clear search</Button>}>
                Search checks names, addresses, subjects and the latest message preview. Try fewer words.
              </EmptyState>
            </div>
          </Specimen>
        </div>
        <div className="spec-page">
          <PageState title="Your session ended" art="scene" action={<Button variant="primary">Sign in</Button>} announce={false}>
            Sign in again to pick up where you left off. Drafts saved on this device are still here.
          </PageState>
          <p className="spec-caption">
            The duck walking its island on the sign-in pages (sign in, signed out), under the message on a phone.
          </p>
        </div>
        <div className="spec-page">
          <PageState
            title="You don’t have access yet"
            action={<Button variant="primary">Sign out</Button>}
            announce={false}
          >
            You’re signed in as Kai Nakamura (kai.nakamura@example.com). Ask an E-Board admin to add you to the eboard-mail
            group. Then sign out and sign in again.
          </PageState>
          <p className="spec-caption">
            The duck standing on a full-page state that reports a problem (no access, not found, errors).
          </p>
        </div>
      </Section>

      <Section id="spec-color" title="Colour">
        {SWATCHES.map((g) => (
          <div key={g.group} className="spec-swatch-group">
            <h3>{g.group}</h3>
            <ul className="spec-swatches">
              {g.tokens.map((t) => {
                const value = tokens[t.name] ?? "";
                return (
                  <li key={t.name} className="spec-swatch">
                    <span className="spec-chip" style={{ background: `var(${t.name})` }} aria-hidden="true" />
                    <span className="spec-swatch-text">
                      <code>{t.name}</code>
                      <span>{t.role}</span>
                      <span className="bp-num">
                        {value} · {contrast(value, white)} on white · {contrast(value, ground)} on ground
                      </span>
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <p className="spec-caption">Contrast is computed in the browser from the live token values. Body text needs 4.5:1; marks and glyphs need 3:1.</p>
      </Section>

      <Section id="spec-type" title="Type">
        <ul className="spec-type">
          {TYPE.map((t) => (
            <li key={t.token}>
              <span style={{ fontSize: `var(${t.token})` }}>{t.sample}</span>
              <span className="spec-caption bp-num">
                {t.px}px · {t.use} · <code>{t.token}</code>
              </span>
            </li>
          ))}
        </ul>
        <p className="spec-caption">Inter only, weights 400, 500 and 600. Nothing is set below 13px.</p>
      </Section>

      <Section id="spec-controls" title="Buttons and small parts">
        <div className="spec-grid">
          <Specimen label="Buttons: primary, secondary, ghost, danger">
            <Button variant="primary">Send</Button>
            <Button>Save signature</Button>
            <Button variant="ghost">Cancel</Button>
            <Button variant="danger">Delete template</Button>
          </Specimen>
          <Specimen label="Small and disabled">
            <Button variant="primary" size="sm">
              Reply
            </Button>
            <Button size="sm">Load more</Button>
            <Button variant="primary" disabled>
              Sending
            </Button>
          </Specimen>
          <Specimen label="Icon buttons (name shown as tooltip)">
            <IconButton label="Reply">
              <Reply />
            </IconButton>
            <IconButton label="Discard draft">
              <Trash2 />
            </IconButton>
            <IconButton label="Search" shortcut="/">
              <Search />
            </IconButton>
          </Specimen>
          <Specimen label="Split button">
            <SplitButton
              onClick={() => undefined}
              menuLabel="More send options"
              menu={
                <>
                  <MenuItem hint="Sets status to Waiting">Send</MenuItem>
                </>
              }
            >
              Send and resolve
            </SplitButton>
          </Specimen>
          <Specimen label="Keyboard hints">
            <Kbd keys={["j"]} />
            <Kbd keys={["k"]} />
            <Kbd keys={["/"]}>Search</Kbd>
          </Specimen>
          <Specimen label="Avatars: 24, 32, 48, an organisation (rounded square), and a team member ringed in the npo colour">
            <Avatar person={PRIYA} size={24} />
            <Avatar person={PRIYA} />
            <Avatar person={MARCUS} size={48} />
            <Avatar person={{ address: "notifications@example.com", name: "" }} />
            <Avatar person={{ address: "alice@example.edu", name: "Alice Ng" }} ring="npo" />
          </Specimen>
          <Specimen label="Avatar tints: eight token pairs, one per person by a stable hash of the address">
            {PEOPLE.map((p) => (
              <span key={p.address} title={p.name}>
                <Avatar person={p} />
              </span>
            ))}
          </Specimen>
          <Specimen label="Mailbox dots">
            {MAILBOXES.slice(0, 4).map((m) => (
              <MailboxDot key={m.id} mailboxId={m.id} label={m.address} />
            ))}
          </Specimen>
          <Specimen label="Recipient chips">
            <Chip person={PRIYA} onRemove={() => undefined} />
            <Chip person={MARCUS} />
            <Chip person={{ address: "hello@blueprint.example.org", name: "Blueprint" }} tone="identity" />
          </Specimen>
        </div>
      </Section>

      <Section id="spec-status" title="Status">
        <div className="spec-grid">
          <Specimen label="Glyphs: needs response, waiting, resolved">
            <StatusGlyph status="needs_response" title="Needs response" />
            <StatusGlyph status="waiting" title="Waiting" />
            <StatusGlyph status="resolved" title="Resolved" />
          </Specimen>
          <Specimen label="Labels">
            <StatusLabel status="needs_response" />
            <StatusLabel status="waiting" />
            <StatusLabel status="resolved" />
          </Specimen>
          <Specimen label="Status button (click to cycle)">
            <StatusButton
              status={status}
              onClick={() =>
                setStatus((s) => (s === "needs_response" ? "waiting" : s === "waiting" ? "resolved" : "needs_response"))
              }
            />
          </Specimen>
          <Specimen label="Mailbox connection">
            <ConnectionState status="active" />
            <ConnectionState status="not_connected" />
            <ConnectionState status="reconnect_required" />
            <ConnectionState status="unavailable" />
          </Specimen>
        </div>
      </Section>

      <Section id="spec-fields" title="Fields and filters">
        <div className="spec-grid">
          <Specimen label="Field with hint">
            <Field id="spec-name" label="Name" hint="Shown in the template picker.">
              <TextInput id="spec-name" defaultValue="Project intake: next steps" aria-describedby="spec-name-hint" />
            </Field>
          </Specimen>
          <Specimen label="Field with error">
            <Field id="spec-to" label="To" error="Enter an address like name@example.org.">
              <TextInput id="spec-to" defaultValue="priya@northside" aria-invalid="true" aria-describedby="spec-to-error" />
            </Field>
          </Specimen>
          <Specimen label="Search">
            <SearchField aria-label="Search conversations (sample)" placeholder="Search" />
          </Specimen>
          <Specimen label="Segmented control">
            <Segmented
              label="Density (sample)"
              value={density}
              options={[
                { value: "comfortable", label: "Comfortable" },
                { value: "compact", label: "Compact" },
              ]}
              onChange={setDensity}
            />
          </Specimen>
          <Specimen label="View tabs">
            <ViewTabs
              label="Views (sample)"
              value={view}
              onChange={setView}
              items={[
                { value: "all", label: "All" },
                { value: "unread", label: "Unread", badge: { count: 3, tone: "plain" } },
                { value: "needs_response", label: "Needs response", badge: { count: 4, tone: "needs" } },
                { value: "sent", label: "Sent" },
                { value: "resolved", label: "Resolved" },
              ]}
            />
          </Specimen>
        </div>
      </Section>

      <Section id="spec-compose" title="Composer parts and overlays">
        <div className="spec-grid spec-grid-wide">
          <Specimen label="Field rows: From with a mailbox chip (menu when there is a choice), To with chips">
            <div className="spec-block">
              <FieldRow label="From" labelId="spec-from-label">
                <div role="group" aria-labelledby="spec-from-label">
                  <MailboxChip
                    id="spec-from"
                    mailbox={MAILBOXES.find((m) => m.id === from)}
                    choices={MAILBOXES.filter((m) => m.canSend)}
                    onChange={setFrom}
                    menuLabel="Send from"
                    emptyText="No mailbox can send"
                  />
                </div>
              </FieldRow>
              <ChipRow
                id="spec-to-row"
                label="To"
                people={[PRIYA, MARCUS]}
                onRemove={() => undefined}
                inputProps={{ placeholder: "", defaultValue: "" }}
              />
              <ChipRow
                id="spec-cc-row"
                label="Cc"
                people={[]}
                error="“rosa@” isn’t an email address."
                inputProps={{ placeholder: "name@example.org", defaultValue: "rosa@" }}
              />
            </div>
          </Specimen>
          <Specimen label="Searchable picker in a popover, and radio menu items with a hint">
            <SearchablePicker
              trigger={
                <IconButton label="Insert template">
                  <Zap />
                </IconButton>
              }
              label="Templates"
              searchLabel="Search templates"
              items={TEMPLATES}
              itemKey={(t) => t.id}
              itemText={(t) => `${t.name} ${t.detail}`}
              renderItem={(t) => <OptionText name={t.name} detail={t.detail} />}
              onPick={(t) => setPicked(t.name)}
            />
            <MenuRoot>
              <MenuTrigger asChild>
                <IconButton label="Choose signature">
                  <PenLine />
                </IconButton>
              </MenuTrigger>
              <MenuContent label="Signature">
                <MenuLabel>Signature</MenuLabel>
                <MenuRadioGroup value={signature} onChange={setSignature}>
                  <MenuRadioItem value="sig-board" hint="Default">
                    Alice (E-Board)
                  </MenuRadioItem>
                  <MenuRadioItem value="sig-short">Alice, short</MenuRadioItem>
                  <MenuRadioItem value="">No signature</MenuRadioItem>
                </MenuRadioGroup>
              </MenuContent>
            </MenuRoot>
            <span className="spec-caption" role="status">
              {picked ? `Inserted “${picked}”` : "Nothing inserted yet"}
            </span>
          </Specimen>
          <Specimen label="Confirm in place: in the row it's about, focus starts on Cancel, nothing dimmed">
            {confirming ? (
              <InlineConfirm
                title="Delete “Sponsor thank-you”?"
                confirmLabel="Delete template"
                busyLabel="Deleting"
                onConfirm={() => setConfirming(false)}
                onCancel={() => setConfirming(false)}
              >
                This deletes it for everyone on the E-Board. Emails already sent don’t change. You can’t undo this.
              </InlineConfirm>
            ) : (
              <Button variant="danger" onClick={() => setConfirming(true)}>
                Delete template
              </Button>
            )}
          </Specimen>
        </div>
      </Section>

      <Section id="spec-rows" title="Conversation rows">
        <ul className="spec-rows">
          {ROWS.map((r) => (
            <li key={r.c.id}>
              <p className="spec-caption">{r.label}</p>
              <ConversationRow
                conversation={r.c}
                mailboxLabel={MAILBOXES.find((m) => m.id === r.c.mailboxId)?.address ?? r.c.mailboxId}
                selected={Boolean(r.selected)}
                query={r.query}
                now={NOW}
                onSelect={() => undefined}
              />
            </li>
          ))}
        </ul>
      </Section>

      <Section id="spec-days" title="Day sections (All mailboxes)">
        <div className="spec-days">
          {groupByDay(DAY_ROWS, (c) => c.lastActivityAt, NOW).map((g) => (
            <section key={g.bucket} aria-labelledby={`spec-day-${g.bucket}`}>
              <SectionHeader id={`spec-day-${g.bucket}`} title={DAY_LABEL[g.bucket]} count={g.items.length} />
              <ul className="spec-rows">
                {g.items.map((c) => (
                  <li key={c.id}>
                    <ConversationRow
                      conversation={c}
                      mailboxLabel={MAILBOXES.find((m) => m.id === c.mailboxId)?.address ?? c.mailboxId}
                      showMailbox
                      selected={c.id === "d2"}
                      now={NOW}
                      onSelect={() => undefined}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))}
        </div>
        <p className="spec-caption">Sections follow the viewer’s calendar day. The open conversation is the solid blue row.</p>
      </Section>

      <Section id="spec-structure" title="Structure and activity">
        <div className="spec-grid spec-grid-wide">
          <Specimen label="Section header">
            <div className="spec-block">
              <SectionHeader title="Open" count={5} />
              <SectionHeader title="Resolved" count={9} />
            </div>
          </Specimen>
          <Specimen label="Empty state">
            <div className="spec-block spec-panel">
              <EmptyState title="Nothing needs a response">New emails and replies that need an answer show up here.</EmptyState>
            </div>
          </Specimen>
          <Specimen label="Properties">
            <div className="spec-block">
              <Properties
                rows={[
                  { label: "Status", value: <StatusLabel status="waiting" /> },
                  { label: "Mailbox", value: "sponsor@blueprint.example.org" },
                  { label: "Contact", value: "Marcus Lee" },
                  { label: "Organization", value: "lumenworks.example.com" },
                ]}
              />
            </div>
          </Specimen>
          <Specimen label="Settings group">
            <div className="spec-block">
              <SettingsGroup
                rows={[
                  {
                    key: "sig",
                    title: "Alice (E-Board)",
                    description: "Default signature, added to new emails and replies",
                    control: <Button size="sm">Edit</Button>,
                  },
                  {
                    key: "mb",
                    title: "blueprint.team@example.com",
                    description: "Waiting for Google authorization.",
                    control: <ConnectionState status="not_connected" />,
                  },
                ]}
              />
            </div>
          </Specimen>
          <Specimen label="Activity strip">
            <div className="spec-block">
              <ActivityStrip entries={HISTORY} now={NOW} />
            </div>
          </Specimen>
          <Specimen label="Timeline">
            <div className="spec-block">
              <Timeline
                items={[
                  { key: "1", title: "Email received", at: at(60 * 5) },
                  { key: "2", title: "Alice Ng replied", detail: "Delivered", at: at(60 * 3), tone: "good" },
                  { key: "3", title: "Dana Park sent a reply", detail: "Not confirmed", at: at(30), tone: "pending" },
                  { key: "4", title: "Send failed", detail: "The recipient’s server sent it back", at: at(10), tone: "bad" },
                ]}
              />
            </div>
          </Specimen>
          <Specimen label="Event line between messages">
            <div className="spec-block">
              <EventLine entry={HISTORY[2]!} />
            </div>
          </Specimen>
          <Specimen label="Notices">
            <div className="spec-block spec-stack">
              <p className="bp-notice">
                <ImageOff aria-hidden="true" />
                Remote images are blocked so senders can’t tell when you open this email.
              </p>
              <p className="bp-notice">
                <Info aria-hidden="true" />
                Bob Ruiz already changed this to Waiting, so your change wasn’t saved.
              </p>
              <p className="bp-notice" data-tone="danger">
                <AlertTriangle aria-hidden="true" />
                Amazon SES flagged this email as likely spam, so its attachments are blocked.
              </p>
            </div>
          </Specimen>
        </div>
      </Section>

      <Section id="spec-sidebars" title="Sidebar styles">
        <p className="spec-lede">
          Two styles to compare, picked from the account menu under Sidebar style. Below 1280px wide, either one collapses to
          the icon rail.
        </p>
        <div className="spec-rails">
          <figure className="spec-rail">
            <div className="spec-rail-frame">
              <Sidebar {...sidebarProps} sidebarStyle="list" collapsed={false} />
            </div>
            <figcaption className="spec-caption">Mailbox list</figcaption>
          </figure>
          <figure className="spec-rail">
            <div className="spec-rail-frame">
              <Sidebar {...sidebarProps} sidebarStyle="switcher" collapsed={false} />
            </div>
            <figcaption className="spec-caption">Mailbox menu</figcaption>
          </figure>
          <figure className="spec-rail">
            <div className="spec-rail-frame">
              <Sidebar {...sidebarProps} sidebarStyle="list" collapsed />
            </div>
            <figcaption className="spec-caption">Collapsed, mailbox list</figcaption>
          </figure>
          <figure className="spec-rail">
            <div className="spec-rail-frame">
              <Sidebar {...sidebarProps} sidebarStyle="switcher" collapsed />
            </div>
            <figcaption className="spec-caption">Collapsed, mailbox menu</figcaption>
          </figure>
        </div>
      </Section>

      <footer className="spec-footer">
        <p>Names, organizations and addresses on this page are fictional samples.</p>
      </footer>
    </div>
  );
}
