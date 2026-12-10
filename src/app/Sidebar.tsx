import type { ReactNode } from "react";
import { ChevronDown, Inbox, LogOut, Mail, PanelLeftClose, PanelLeftOpen, Send, Settings, SquarePen, Trash2 } from "lucide-react";
import type { ConversationView, MailboxSummary } from "@/api/types";
import {
  Avatar,
  BrandLockup,
  BrandMark,
  Button,
  ConnectionState,
  IconButton,
  MailboxDot,
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRadioGroup,
  MenuRadioItem,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
  StatusGlyph,
} from "@/design";
import { VIEWS, primaryDomain, scopeName, shortName, viewCount, type Scope } from "@/features/inbox/views";
import { clock, type Freshness } from "@/features/inbox/listState";
import { countText, pluralForm, spokenCount } from "@/lib/format";
import { emptyTally, type Counts, type Tally } from "./counts";
import { SIDEBAR_STYLES, parseSidebarStyle, type SidebarStyle } from "./preferences";

export interface Account {
  name: string;
  email: string;
  /** Photo for the member's avatar, once they have uploaded one. */
  photoUrl?: string;
  /** The photo didn't load: fetch a fresh link. */
  onPhotoError?: () => void;
}

interface AccountMenuProps {
  account: Account;
  sidebarStyle: SidebarStyle;
  onSidebarStyle: (style: SidebarStyle) => void;
  /** Settings belong to the settings feature; the item only appears when this is wired. */
  onOpenSettings?: () => void;
  /** Ends the session (managed login only; local development has none). */
  onSignOut?: () => void;
}

export interface SidebarProps extends AccountMenuProps {
  collapsed: boolean;
  /** False below 1280px, where the rail is always icon-only. */
  canToggle: boolean;
  onToggleCollapsed: () => void;
  mailboxes: MailboxSummary[];
  counts?: Counts;
  scope: Scope;
  onScope: (scope: Scope) => void;
  view: ConversationView;
  onView: (view: ConversationView) => void;
  /** "New email". Rendered only when provided. */
  onCompose?: () => void;
  /** False on pages that are not a list (settings): no mailbox or view is marked current. */
  highlight?: boolean;
  /** Mailbox whose colour rings the member's avatar. */
  ring?: string;
  /** When the mail on screen may be out of date: one line at the foot of the sidebar. */
  freshness?: Freshness;
  onRetry?: () => void;
}

/** "hello" with the shared domain kept for screen readers; other addresses in full. */
function MailboxName({ address, primary }: { address: string; primary?: string }) {
  const n = shortName(address, primary);
  return (
    <>
      {n.local}
      {n.domain ? <span className="bp-visually-hidden">{n.domain}</span> : null}
    </>
  );
}

/** The account part of every menu: who is signed in, the sidebar style, and Settings. */
function AccountItems({ account, sidebarStyle, onSidebarStyle, onOpenSettings, onSignOut }: AccountMenuProps) {
  return (
    <>
      <MenuLabel>
        <span className="account-label">
          <strong>{account.name}</strong>
          <span>{account.email}</span>
        </span>
      </MenuLabel>
      <MenuSeparator />
      <MenuLabel>Sidebar style</MenuLabel>
      <MenuRadioGroup
        value={sidebarStyle}
        onChange={(v) => {
          const next = parseSidebarStyle(v);
          if (next) onSidebarStyle(next);
        }}
      >
        {SIDEBAR_STYLES.map((s) => (
          <MenuRadioItem key={s.value} value={s.value}>
            {s.label}
          </MenuRadioItem>
        ))}
      </MenuRadioGroup>
      {onOpenSettings || onSignOut ? <MenuSeparator /> : null}
      {onOpenSettings ? (
        <MenuItem icon={<Settings />} onSelect={onOpenSettings}>
          Settings
        </MenuItem>
      ) : null}
      {onSignOut ? (
        <MenuItem icon={<LogOut />} onSelect={onSignOut}>
          Sign out
        </MenuItem>
      ) : null}
    </>
  );
}

function tallyFor(scope: Scope, counts?: Counts): Tally | undefined {
  if (!counts) return undefined;
  return scope === "all" ? counts.all : (counts.byMailbox[scope] ?? emptyTally(counts.truncated));
}

/** ", 3 need a response", or ", at least 55 need a response" when the tally stopped short. */
function needsText(n: number, atLeast: boolean): string {
  return `, ${spokenCount(n, atLeast)} ${pluralForm(n, "needs", "need")} a response`;
}

/** The one number beside a mailbox: how many conversations there need a response. */
function NeedsCount({ scope, counts }: { scope: Scope; counts?: Counts }) {
  const t = tallyFor(scope, counts);
  const n = t?.needsResponse ?? 0;
  if (!t || !n) return null;
  return (
    <span className="rail-count">
      <span aria-hidden="true">{countText(n, t.truncated)}</span>
      <span className="bp-visually-hidden">{needsText(n, t.truncated)}</span>
    </span>
  );
}

function countLabel(scope: Scope, counts?: Counts): string {
  const t = tallyFor(scope, counts);
  return t?.needsResponse ? needsText(t.needsResponse, t.truncated) : "";
}

/** A view's count in the switcher rail: exact counts as plain text, lower bounds as "40+" read "at least 40". */
function ViewCount({ n, atLeast }: { n: number; atLeast: boolean }) {
  if (!atLeast) return <span className="rail-count">{n}</span>;
  return (
    <span className="rail-count">
      <span aria-hidden="true">{countText(n, true)}</span>
      <span className="bp-visually-hidden">, {spokenCount(n, true)}</span>
    </span>
  );
}

/**
 * One menu switches between All mailboxes and a single mailbox,
 * listing each with its dot and count, then the account items. Also the phone's top bar.
 */
export function ScopeSwitcher({
  form,
  mailboxes,
  counts,
  scope,
  onScope,
  ...account
}: AccountMenuProps & {
  form: "full" | "icon";
  mailboxes: MailboxSummary[];
  counts?: Counts;
  scope: Scope;
  onScope: (scope: Scope) => void;
}) {
  const name = scopeName(scope, mailboxes);
  const primary = primaryDomain(mailboxes);
  const mark = scope === "all" ? <Inbox aria-hidden="true" /> : <MailboxDot mailboxId={scope} />;
  return (
    <MenuRoot>
      {form === "icon" ? (
        <MenuTrigger asChild>
          <IconButton label={`Mailbox: ${name}. Switch mailbox`} className="bp-icon-btn rail-mark-btn" tooltipSide="right">
            {mark}
          </IconButton>
        </MenuTrigger>
      ) : (
        <MenuTrigger asChild>
          <button type="button" className="switcher-trigger" aria-label={`Mailbox: ${name}. Switch mailbox`}>
            <span className="switcher-mark">{mark}</span>
            <span className="switcher-name">{scope === "all" ? name : <MailboxName address={name} primary={primary} />}</span>
            <ChevronDown aria-hidden="true" className="switcher-chevron" />
          </button>
        </MenuTrigger>
      )}
      <MenuContent label="Switch mailbox" wide side={form === "icon" ? "right" : "bottom"}>
        <MenuRadioGroup value={scope} onChange={onScope}>
          <MenuRadioItem value="all">
            <Inbox className="switcher-item-icon" aria-hidden="true" />
            <span className="switcher-item-name">All mailboxes</span>
            <NeedsCount scope="all" counts={counts} />
          </MenuRadioItem>
          {mailboxes.map((m) => (
            <MenuRadioItem key={m.id} value={m.id}>
              <span className="switcher-item-icon">
                <MailboxDot mailboxId={m.id} />
              </span>
              <span className="switcher-item-name">{m.address}</span>
              {m.status === "active" ? (
                <NeedsCount scope={m.id} counts={counts} />
              ) : (
                <ConnectionState status={m.status} />
              )}
            </MenuRadioItem>
          ))}
        </MenuRadioGroup>
        <MenuSeparator />
        <AccountItems {...account} />
      </MenuContent>
    </MenuRoot>
  );
}

function AccountMenu({ form, ring, ...props }: AccountMenuProps & { form: "full" | "icon"; ring?: string }) {
  const person = { address: props.account.email, name: props.account.name };
  const avatar = <Avatar person={person} size={28} ring={ring} photoUrl={props.account.photoUrl} onPhotoError={props.account.onPhotoError} />;
  return (
    <MenuRoot>
      {form === "icon" ? (
        <MenuTrigger asChild>
          <IconButton label={`Account: ${props.account.name}`} className="bp-icon-btn rail-mark-btn" tooltipSide="right">
            {avatar}
          </IconButton>
        </MenuTrigger>
      ) : (
        <MenuTrigger asChild>
          <button type="button" className="account-trigger" aria-label={`Account: ${props.account.name}`}>
            {avatar}
            <span>{props.account.name}</span>
          </button>
        </MenuTrigger>
      )}
      <MenuContent label="Account" side={form === "icon" ? "right" : "top"}>
        <AccountItems {...props} />
      </MenuContent>
    </MenuRoot>
  );
}

/** One line at the foot of the sidebar when the mail on screen may be out of date. */
function FreshnessLine({ freshness, onRetry }: { freshness: Exclude<Freshness, { kind: "live" }>; onRetry?: () => void }) {
  return (
    <p className="rail-fresh" role="status">
      <span className="rail-fresh-dot" aria-hidden="true" />
      <span className="rail-fresh-text">
        {freshness.kind === "offline" ? "Offline" : "Couldn’t refresh"}, mail as of {clock(freshness.at)}
      </span>
      {freshness.kind === "failed" && onRetry ? (
        <button type="button" className="rail-fresh-retry" onClick={onRetry}>
          Try again
        </button>
      ) : null}
    </p>
  );
}


function Brand() {
  return (
    <span className="brand">
      <BrandLockup />
    </span>
  );
}

const VIEW_ICON: Record<ConversationView, ReactNode> = {
  all: <Inbox aria-hidden="true" />,
  unread: <Mail aria-hidden="true" />,
  needs_response: <StatusGlyph status="needs_response" />,
  sent: <Send aria-hidden="true" />,
  resolved: <StatusGlyph status="resolved" />,
  trash: <Trash2 aria-hidden="true" />,
};

/** One row of the expanded rail. */
function RailItem({
  current,
  onClick,
  icon,
  children,
  end,
}: {
  current: boolean;
  onClick: () => void;
  icon: ReactNode;
  children: ReactNode;
  end?: ReactNode;
}) {
  return (
    <li>
      <button type="button" className="rail-item" aria-current={current ? "page" : undefined} onClick={onClick}>
        <span className="rail-item-icon">{icon}</span>
        <span className="rail-item-text">{children}</span>
        {end}
      </button>
    </li>
  );
}

/**
 * The left rail in either style the user can pick (account menu, "Sidebar style"):
 *  - "list": brand, All mailboxes and one row per mailbox with dot and count.
 *  - "switcher": a mailbox menu above the views.
 * When collapsed, each icon retains its accessible name and tooltip.
 */
export function Sidebar(props: SidebarProps) {
  const { collapsed, canToggle, onToggleCollapsed, mailboxes, counts, onScope, onView, onCompose, highlight = true, ring } = props;
  const stale = props.freshness && props.freshness.kind !== "live" ? props.freshness : undefined;
  // Off the list pages nothing is current; the switcher still names the last mailbox.
  const scope = highlight ? props.scope : "";
  const view = highlight ? props.view : undefined;
  const account: AccountMenuProps = {
    account: props.account,
    sidebarStyle: props.sidebarStyle,
    onSidebarStyle: props.onSidebarStyle,
    onOpenSettings: props.onOpenSettings,
    onSignOut: props.onSignOut,
  };
  const switcher = props.sidebarStyle === "switcher";
  const primary = primaryDomain(mailboxes);
  const toggle = canToggle ? (
    <IconButton label={collapsed ? "Expand sidebar" : "Collapse sidebar"} onClick={onToggleCollapsed}>
      {collapsed ? <PanelLeftOpen /> : <PanelLeftClose />}
    </IconButton>
  ) : null;
  const compose = onCompose ? (
    collapsed ? (
      <IconButton label="New email" tooltipSide="right" onClick={onCompose}>
        <SquarePen />
      </IconButton>
    ) : (
      <Button variant="quiet" className="rail-compose" onClick={onCompose}>
        <SquarePen aria-hidden="true" />
        New email
      </Button>
    )
  ) : null;

  if (collapsed) {
    return (
      <nav className="rail" data-collapsed="" aria-label={switcher ? "Mailbox and views" : "Mailboxes"}>
        <div className="rail-head">
          {switcher ? (
            <ScopeSwitcher form="icon" mailboxes={mailboxes} counts={counts} scope={props.scope} onScope={onScope} {...account} />
          ) : (
            <span className="rail-brand">
              <BrandMark label="Blueprint Mail" />
            </span>
          )}
          {toggle}
        </div>
        {compose}
        <ul className="rail-icons">
          {switcher
            ? VIEWS.map((v) => {
                const t = props.scope === "all" ? counts?.all : counts?.byMailbox[props.scope];
                const n = viewCount(v.value, t);
                return (
                  <li key={v.value}>
                    <IconButton
                      label={n ? `${v.label}, ${spokenCount(n, t?.truncated)}` : v.label}
                      aria-current={view === v.value ? "page" : undefined}
                      className="bp-icon-btn rail-icon"
                      tooltipSide="right"
                      onClick={() => onView(v.value)}
                    >
                      {VIEW_ICON[v.value]}
                    </IconButton>
                  </li>
                );
              })
            : [
                <li key="all">
                  <IconButton
                    label={`All mailboxes${countLabel("all", counts)}`}
                    aria-current={scope === "all" && view !== "trash" ? "page" : undefined}
                    className="bp-icon-btn rail-icon"
                    tooltipSide="right"
                    onClick={() => onScope("all")}
                  >
                    <Inbox />
                    {counts?.all.unread ? <span className="rail-unread" aria-hidden="true" /> : null}
                  </IconButton>
                </li>,
                ...mailboxes.map((m) => (
                  <li key={m.id}>
                    <IconButton
                      label={`${m.address}${m.status === "active" ? countLabel(m.id, counts) : `, ${m.statusDetail ?? "Not connected"}`}`}
                      aria-current={scope === m.id && view !== "trash" ? "page" : undefined}
                      className="bp-icon-btn rail-icon"
                      tooltipSide="right"
                      data-inactive={m.status !== "active" || undefined}
                      onClick={() => onScope(m.id)}
                    >
                      <MailboxDot mailboxId={m.id} />
                      {counts?.byMailbox[m.id]?.unread ? <span className="rail-unread" aria-hidden="true" /> : null}
                    </IconButton>
                  </li>
                )),
                <li key="trash">
                  <IconButton
                    label="Trash"
                    aria-current={view === "trash" ? "page" : undefined}
                    className="bp-icon-btn rail-icon"
                    tooltipSide="right"
                    onClick={() => onView("trash")}
                  >
                    <Trash2 />
                  </IconButton>
                </li>,
              ]}
        </ul>
        {switcher ? null : (
          <div className="rail-foot">
            <AccountMenu form="icon" ring={ring} {...account} />
          </div>
        )}
      </nav>
    );
  }

  return (
    <nav className="rail" aria-label={switcher ? "Mailbox and views" : "Mailboxes"}>
      <div className="rail-head">
        {switcher ? (
          <ScopeSwitcher form="full" mailboxes={mailboxes} counts={counts} scope={props.scope} onScope={onScope} {...account} />
        ) : (
          <Brand />
        )}
        {toggle}
      </div>
      {compose}
      {switcher ? (
        <ul className="rail-list">
          {VIEWS.map((v) => {
            const t = props.scope === "all" ? counts?.all : counts?.byMailbox[props.scope];
            const n = viewCount(v.value, t);
            return (
              <RailItem
                key={v.value}
                current={view === v.value}
                onClick={() => onView(v.value)}
                icon={VIEW_ICON[v.value]}
                end={n ? <ViewCount n={n} atLeast={t?.truncated ?? false} /> : null}
              >
                {v.label}
              </RailItem>
            );
          })}
        </ul>
      ) : (
        <>
          <ul className="rail-list">
            <RailItem
              current={scope === "all" && view !== "trash"}
              onClick={() => onScope("all")}
              icon={<Inbox aria-hidden="true" />}
              end={<NeedsCount scope="all" counts={counts} />}
            >
              All mailboxes
            </RailItem>
          </ul>
          {mailboxes.length ? (
            <section aria-label="Mailboxes">
              <h2 className="rail-label">Mailboxes</h2>
              <ul className="rail-list">
                {mailboxes.map((m) => (
                  <RailItem
                    key={m.id}
                    current={scope === m.id && view !== "trash"}
                    onClick={() => onScope(m.id)}
                    icon={<MailboxDot mailboxId={m.id} />}
                    end={m.status === "active" ? <NeedsCount scope={m.id} counts={counts} /> : null}
                  >
                    <span className="rail-item-name" title={m.address}>
                      <MailboxName address={m.address} primary={primary} />
                    </span>
                    {m.status === "active" ? null : <ConnectionState status={m.status} />}
                  </RailItem>
                ))}
              </ul>
            </section>
          ) : null}
          <ul className="rail-list">
            <RailItem current={view === "trash"} onClick={() => onView("trash")} icon={<Trash2 aria-hidden="true" />}>
              Trash
            </RailItem>
          </ul>
        </>
      )}
      <div className="rail-foot">
        {stale ? <FreshnessLine freshness={stale} onRetry={props.onRetry} /> : null}
        {switcher ? null : (
          <div className="rail-me">
            <AccountMenu form="full" ring={ring} {...account} />
            {props.onOpenSettings ? (
              <IconButton label="Settings" onClick={props.onOpenSettings}>
                <Settings />
              </IconButton>
            ) : null}
          </div>
        )}
      </div>
    </nav>
  );
}
