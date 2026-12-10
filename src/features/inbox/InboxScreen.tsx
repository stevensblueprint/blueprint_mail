import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { keepPreviousData, useInfiniteQuery, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowLeft, SquarePen } from "lucide-react";
import { conversationListQuery, conversationQuery, countsQuery, type ListFilter } from "@/api/queries";
import type { ConversationSummary, ConversationView, MailboxStatus, Me } from "@/api/types";
import { BrandMark, Button, ByteArt, EmptyState, IconButton } from "@/design";
import { useAuth } from "@/auth/AuthContext";
import { useLayout, useNow } from "@/app/hooks";
import { useOnline } from "@/app/online";
import { usePreferences } from "@/app/preferences";
import { useTeam } from "@/app/team";
import { closeWelcomeOffer, useWelcomeOffer } from "@/app/welcome";
import { ScopeSwitcher, Sidebar } from "@/app/Sidebar";
import { documentTitle, useDocumentTitle } from "@/app/title";
import type { MailShellSlots } from "@/app/slots";
import { historyState, inboxPath, settingsPath, useLocation } from "@/lib/router";
import { ListPane } from "./ListPane";
import { ThreadPane } from "./ThreadPane";
import { listState } from "./listState";
import { VIEWS, listQuery, parseView, primaryDomain, scopeName, shortName, type Scope } from "./views";

const HIDDEN_FROM_RAIL = new Set<MailboxStatus>(["not_connected", "unavailable"]);

export type ShellPage =
  | { kind: "inbox"; mailboxId?: string; conversationId?: string }
  | { kind: "settings"; section: string };

/**
 * The inbox has a navigation rail, conversation list and thread. On a
 * phone it is one column: the list, then the thread with a back button. Settings render in the
 * same shell, beside the rail.
 *
 * URL is the state: /m/{mb}/c/{id} is the open conversation; ?scope keeps the list's mailbox
 * filter when it differs from the conversation's own mailbox; ?view and ?q filter the list.
 */
export function InboxScreen({ me, page, slots }: { me: Me; page: ShellPage; slots: MailShellSlots }) {
  const route: { mailboxId?: string; conversationId?: string } = page.kind === "inbox" ? page : {};
  const inSettings = page.kind === "settings";
  const { path, search, navigate } = useLocation();
  const auth = useAuth();
  const { phone, narrowRail, wide } = useLayout();
  const [prefs, setPrefs] = usePreferences();
  const now = useNow();
  const queryClient = useQueryClient();
  const online = useOnline();
  const team = useTeam();
  const counts = useQuery(countsQuery()).data;
  const [detailsPref, setDetailsPref] = useState<boolean>();
  const openedFromList = useRef(false);

  const { mailboxId: openMailbox, conversationId: openId } = route;
  const open = useMemo(() => (openMailbox && openId ? { mailboxId: openMailbox, id: openId } : undefined), [openMailbox, openId]);
  // On a phone the list marks the last conversation opened, after going back to it.
  const openKey = open ? `${open.mailboxId}/${open.id}` : undefined;
  const [lastOpened, setLastOpened] = useState(openKey);
  if (openKey && openKey !== lastOpened) setLastOpened(openKey);
  const scope: Scope = search.get("scope") ?? route.mailboxId ?? "all";
  const view = parseView(search.get("view"));
  const q = search.get("q") ?? "";
  const scopeMailbox = scope === "all" ? undefined : me.mailboxes.find((m) => m.id === scope);
  const unknownScope = scope !== "all" && !scopeMailbox;
  const inactive = scopeMailbox && scopeMailbox.status !== "active" ? scopeMailbox : undefined;

  const filter: ListFilter = { mailboxId: scope === "all" ? undefined : scope, view, q };
  const listQ = useInfiniteQuery({
    ...conversationListQuery(filter),
    enabled: !inactive && !unknownScope && !inSettings,
    // While a new search loads, keep the previous search's rows (same mailbox and view) on screen.
    placeholderData: (prev, prevQuery) => (prevQuery && sameListExceptSearch(prevQuery.queryKey, filter) ? keepPreviousData(prev) : undefined),
  });
  const list = listState(listQ, online);
  const retryList = () => void listQ.refetch();

  // The composer's code loads in the background once the inbox has settled.
  const warmCompose = slots.warmCompose;
  useEffect(() => {
    if (!warmCompose) return;
    const t = window.setTimeout(warmCompose, 2_000);
    return () => window.clearTimeout(t);
  }, [warmCompose]);

  /** Hovering or focusing a row: fetch the thread ahead of the click, unless that would mark it read. */
  const onIntent = useCallback(
    (c: ConversationSummary) => {
      warmCompose?.();
      if (!c.unread) void queryClient.prefetchQuery(conversationQuery(c.mailboxId, c.id));
    },
    [queryClient, warmCompose],
  );

  /** The list's own URL for a scope, view and search. */
  const listHref = useCallback(
    (s: Scope, v: ConversationView, query: string) => inboxPath(s) + listQuery({ view: v, q: query }),
    [],
  );
  const conversationHref = (c: { mailboxId: string; id: string }) =>
    inboxPath(scope, c) + listQuery({ scope: scope === c.mailboxId ? undefined : scope, view, q });

  const go = (s: Scope, v: ConversationView, query: string, replace = false) => {
    // Keep the open conversation when it still belongs to the new list; otherwise close it.
    if (open && (s === "all" || s === open.mailboxId)) {
      navigate(inboxPath(s, open) + listQuery({ scope: s === open.mailboxId ? undefined : s, view: v, q: query }), { replace });
    } else {
      navigate(listHref(s, v, query), { replace });
    }
  };

  const onQuery = (next: string) => {
    const target = open
      ? inboxPath(scope, open) + listQuery({ scope: scope === open.mailboxId ? undefined : scope, view, q: next })
      : listHref(scope, view, next);
    navigate(target, { replace: true });
  };

  const onOpen = (c: ConversationSummary) => {
    openedFromList.current = true;
    setComposeOver(null);
    navigate(conversationHref(c));
  };

  const onBack = () => {
    if (openedFromList.current) {
      openedFromList.current = false;
      window.history.back();
    } else {
      navigate(listHref(scope, view, q), { replace: true });
    }
  };

  // New email, while open: on a desktop it takes the reading pane until it is closed or another
  // conversation opens (its draft stays either way). Holds the conversation it replaced, "" for none.
  const [composeOver, setComposeOver] = useState<string | null>(null);
  const composing = composeOver !== null && composeOver === (openKey ?? "");
  const renderNewEmail = slots.renderNewEmail;
  const onCompose = renderNewEmail
    ? () => {
        // From Settings on a desktop, back to the inbox, where the reading pane holds it.
        if (inSettings && !phone) navigate("/");
        setComposeOver(inSettings ? "" : (openKey ?? ""));
      }
    : undefined;
  const newEmail =
    renderNewEmail && composing
      ? renderNewEmail({
          me,
          mailboxId: scopeMailbox?.id,
          placement: phone ? "sheet" : "pane",
          onClose: () => setComposeOver(null),
        })
      : null;
  const newEmailPane = phone ? null : newEmail;

  // The welcome card: until the profile is set up (closing it here lasts for this visit), or
  // once more when offered after a send.
  const offered = useWelcomeOffer();
  const [welcomeClosed, setWelcomeClosed] = useState(false);
  const showWelcome = Boolean(slots.renderWelcome) && ((!me.profile.onboardedAt && !welcomeClosed) || offered);
  const welcome = showWelcome
    ? slots.renderWelcome?.({
        me,
        // It sits in the page, so it waits to be reached rather than taking focus.
        autoFocus: false,
        onClose: () => {
          setWelcomeClosed(true);
          closeWelcomeOffer();
        },
      })
    : null;

  const settings = slots.settings;
  const firstSection = settings?.sections[0];
  const onOpenSettings = firstSection
    ? () =>
        navigate(settingsPath(firstSection), {
          state: { returnTo: inSettings ? historyState().returnTo : path + (search.size ? `?${search.toString()}` : "") },
        })
    : undefined;
  const onSignOut = auth.signOut;
  const leaveSettings = () => {
    if (historyState().returnTo) window.history.back();
    else navigate("/");
  };

  const account = { name: me.name, email: me.email, photoUrl: me.profile.photoUrl, onPhotoError: team.onPhotoError };
  // Mailboxes that can't be used (not connected, unavailable) are listed in Settings, not here.
  const railMailboxes = useMemo(() => me.mailboxes.filter((m) => !HIDDEN_FROM_RAIL.has(m.status)), [me.mailboxes]);
  // The member's avatar ring: the mailbox on screen, else their first one.
  const ringMailbox = scopeMailbox?.id ?? me.mailboxes.find((m) => m.status === "active")?.id;
  const switcher = prefs.sidebar === "switcher";
  const collapsed = narrowRail || prefs.railCollapsed;
  const tally = counts ? (scope === "all" ? counts.all : counts.byMailbox[scope]) : undefined;
  const detailsOpen = detailsPref ?? wide;
  const title = unknownScope ? "Mailbox not found" : scopeName(scope, me.mailboxes);
  // The list names Trash itself: on a desktop no tab says so, and the sidebar may show only icons.
  const listTitle = view === "trash" && !unknownScope ? (scope === "all" ? "Trash" : `Trash in ${title}`) : title;
  const selectedKey = newEmailPane ? undefined : open ? `${open.mailboxId}/${open.id}` : phone ? lastOpened : undefined;

  // The tab names what is on screen: the open conversation, else the view (or mailbox, on All).
  // Reads the thread from the cache only; ThreadPane does the fetching.
  const openSubject = useQuery({
    ...conversationQuery(open?.mailboxId ?? "", open?.id ?? ""),
    enabled: false,
    select: (d) => d.subject || "(no subject)",
  }).data;
  const listName =
    view !== "all"
      ? (VIEWS.find((v) => v.value === view)?.label ?? title)
      : scopeMailbox
        ? shortName(scopeMailbox.address, primaryDomain(me.mailboxes)).local
        : title;
  useDocumentTitle(
    documentTitle(inSettings ? "Settings" : open ? (openSubject ?? listName) : listName, tally?.needsResponse ?? 0, tally?.truncated),
  );

  const phoneTitle = phone ? (
    <ScopeSwitcher
      form="full"
      mailboxes={railMailboxes}
      counts={counts}
      scope={scope}
      onScope={(s) => go(s, view, "")}
      account={account}
      sidebarStyle={prefs.sidebar}
      onSidebarStyle={(sidebar) => setPrefs({ sidebar })}
      onOpenSettings={onOpenSettings}
      onSignOut={onSignOut}
    />
  ) : undefined;
  const phoneActions =
    phone && onCompose ? (
      <IconButton label="New email" onClick={onCompose}>
        <SquarePen />
      </IconButton>
    ) : undefined;

  const settingsPane =
    inSettings && settings ? (
      <main className="settings-pane min-h-0 min-w-0 overflow-y-auto bg-surface" aria-label="Settings">
        {phone ? (
          <div className="settings-bar sticky top-0 z-10 flex h-bar items-center px-2">
            <Button variant="ghost" onClick={leaveSettings} aria-label="Back to inbox">
              <ArrowLeft aria-hidden="true" />
              Inbox
            </Button>
          </div>
        ) : null}
        {settings.render({
          me,
          section: page.section,
          onNavigate: (next) => navigate(settingsPath(next), { replace: true, state: historyState() }),
        })}
      </main>
    ) : null;

  return (
    <div
      className="inbox"
      data-phone={phone || undefined}
      data-open={open ? "" : undefined}
      data-page={inSettings ? "settings" : undefined}
    >
      {phone ? null : (
        <Sidebar
          collapsed={collapsed}
          canToggle={!narrowRail}
          onToggleCollapsed={() => setPrefs({ railCollapsed: !prefs.railCollapsed })}
          mailboxes={railMailboxes}
          counts={counts}
          scope={scope}
          // In the list-style sidebar Trash is a place of its own, so choosing a mailbox leaves it.
          onScope={(s) => go(s, view === "trash" && !switcher ? "all" : view, "")}
          view={view}
          // In the list-style sidebar Trash sits apart from the mailboxes and covers them all.
          onView={(v) => (v === "trash" && !switcher ? go("all", "trash", "") : go(scope, v, q))}
          account={account}
          sidebarStyle={prefs.sidebar}
          onSidebarStyle={(sidebar) => setPrefs({ sidebar })}
          onOpenSettings={onOpenSettings}
          onSignOut={onSignOut}
          onCompose={onCompose}
          highlight={!inSettings}
          ring={ringMailbox}
          freshness={list.phase === "ready" ? list.freshness : undefined}
          onRetry={retryList}
        />
      )}
      {settingsPane}
      {inSettings ? null : unknownScope ? (
        <section className="list-pane" aria-label="Mailbox not found" hidden={phone && Boolean(open)}>
          <div className="list-head">
            <div className="list-title">
              <h2>{phoneTitle ?? "Mailbox not found"}</h2>
            </div>
          </div>
          <EmptyState title="No mailbox matches this link" art={<ByteArt size={72} />}>
            Choose a mailbox from the {phone ? "menu above" : "sidebar"}.
          </EmptyState>
        </section>
      ) : (
        <ListPane
          title={listTitle}
          inactiveMailbox={inactive}
          mailboxes={me.mailboxes}
          view={view}
          onView={(v) => go(scope, v, q)}
          // On a desktop, Trash is a sidebar place: the inbox tabs don't apply there.
          showTabs={phone || (!switcher && view !== "trash")}
          trashTab={phone}
          mixed={scope === "all"}
          groupToggle={!phone}
          showFreshness={phone}
          q={q}
          onQuery={onQuery}
          grouped={prefs.grouped}
          onGrouped={(grouped) => setPrefs({ grouped })}
          tally={tally}
          list={list}
          onLoadMore={() => void listQ.fetchNextPage()}
          onRetry={retryList}
          onIntent={onIntent}
          selectedKey={selectedKey}
          onOpen={onOpen}
          hidden={phone && Boolean(open)}
          titleNode={phoneTitle}
          brand={phone ? <BrandMark /> : undefined}
          actions={phoneActions}
          banner={phone ? welcome : undefined}
          now={now}
        />
      )}
      {inSettings ? null : newEmailPane ? (
        <main className="thread-pane" aria-label="New email">
          {welcome ? <div className="thread-welcome">{welcome}</div> : null}
          {newEmailPane}
        </main>
      ) : open ? (
        <main className="thread-pane" aria-label="Conversation">
          {!phone && welcome ? <div className="thread-welcome">{welcome}</div> : null}
          <ThreadPane
            key={`${open.mailboxId}/${open.id}`}
            mailboxId={open.mailboxId}
            conversationId={open.id}
            mailbox={me.mailboxes.find((m) => m.id === open.mailboxId)}
            query={q || undefined}
            phone={phone}
            detailsOpen={detailsOpen}
            onToggleDetails={() => setDetailsPref(!detailsOpen)}
            onBack={onBack}
            me={me}
            renderComposer={slots.renderReplyComposer}
            now={now}
          />
        </main>
      ) : phone ? null : welcome ? (
        <main className="thread-pane thread-empty" data-welcome="" aria-label="Welcome">
          {welcome}
        </main>
      ) : (
        <main className="thread-pane thread-empty" aria-label="Conversation">
          <EmptyState
            title="No conversation open"
            // One Byte per screen: when the list is already showing its own empty state, this pane stays plain.
            art={list.phase === "ready" && list.items.length === 0 ? undefined : <ByteArt size={96} />}
          >
            Choose one from the list, or use j and k to move and Enter to open.
          </EmptyState>
        </main>
      )}
      {phone ? newEmail : null}
    </div>
  );
}

/** True when `key` is the list for the same mailbox and view as `filter`, only searched differently. */
function sameListExceptSearch(key: readonly unknown[], filter: ListFilter): boolean {
  const prev = key[2] as { mailboxId: string | null; view: string } | undefined;
  return prev !== undefined && prev.mailboxId === (filter.mailboxId ?? null) && prev.view === filter.view;
}
