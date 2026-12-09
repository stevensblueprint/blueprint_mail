import { lazy, Suspense, useEffect, useRef, type ReactNode } from "react";
import { useQuery, useQueryClient, type UseQueryResult } from "@tanstack/react-query";
import { ApiFailure, NetworkError } from "@/api/client";
import { keys, meQuery } from "@/api/queries";
import type { Me } from "@/api/types";
import { useAuth } from "@/auth/AuthContext";
import { Button, TooltipProvider } from "@/design";
import { InboxScreen } from "@/features/inbox/InboxScreen";
import { historyState, parseRoute, settingsPath, useLocation } from "@/lib/router";
import { CallbackPage, MisconfiguredPage, NoAccessPage, SignInPage, SignedOutPage } from "./AuthPages";
import { errorMessage } from "./hooks";
import { LoadBoundary } from "./LoadBoundary";
import { PageLoading, PageState } from "./PageState";
import type { MailShellSlots } from "./slots";
import { SesRedirect } from "./SesRedirect";

const DesignSpecimen = lazy(() => import("@/features/design-specimen/DesignSpecimen"));

type MeState =
  | { phase: "loading" }
  | { phase: "unauthenticated" }
  | { phase: "forbidden" }
  | { phase: "error"; title: string; message: string }
  | { phase: "ready"; me: Me };

/**
 * Where the session stands. A 401 or 403 wins over cached data (the session ended or access was
 * removed); any other failure keeps showing the member already loaded.
 */
function meState(q: UseQueryResult<Me>): MeState {
  const err = q.error;
  if (err instanceof ApiFailure && err.status === 401) return { phase: "unauthenticated" };
  if (err instanceof ApiFailure && err.status === 403) return { phase: "forbidden" };
  if (q.data) return { phase: "ready", me: q.data };
  if (err) {
    // "Couldn't reach" only when no answer came back; a 500 did reach the service.
    const title = err instanceof NetworkError ? "Couldn’t reach the mail service" : "The mail service had a problem";
    return { phase: "error", title, message: errorMessage(err) };
  }
  return { phase: "loading" };
}

/**
 * The Blueprint Mail web app. Integration passes the compose and settings features in `slots`;
 * each control that needs one renders only when it is provided.
 */
export function App({ slots = {} }: { slots?: MailShellSlots }) {
  const auth = useAuth();
  const { path, navigate } = useLocation();
  const route = parseRoute(path);
  const settings = slots.settings;
  const settingsSection =
    route.name === "settings" && settings ? (route.section ?? settings.sections[0]) : undefined;
  const knownSection = settingsSection !== undefined && settings?.sections.includes(settingsSection);
  const needsMe =
    auth.mode !== "misconfigured" && (route.name === "inbox" || route.name === "ses" || Boolean(knownSection));
  const meQ = useQuery({ ...meQuery(), enabled: needsMe });
  const me = meState(meQ);
  const retry = () => void meQ.refetch();
  const queryClient = useQueryClient();

  // /settings opens the first section, keeping where the user came from.
  const bareSettings = route.name === "settings" && !route.section && settingsSection !== undefined;
  useEffect(() => {
    if (bareSettings && settingsSection) navigate(settingsPath(settingsSection), { replace: true, state: historyState() });
  }, [bareSettings, settingsSection, navigate]);

  // When the signed-in member changes (or signs out), drop everything cached for the last one:
  // their signatures, and mail they may no longer be allowed to see.
  const lastSub = useRef<string | null | undefined>(undefined);
  const sub = me.phase === "ready" ? me.me.sub : me.phase === "unauthenticated" || me.phase === "forbidden" ? null : undefined;
  useEffect(() => {
    if (sub === undefined || sub === lastSub.current) return;
    if (lastSub.current !== undefined) queryClient.removeQueries({ predicate: (q) => q.queryKey[0] !== keys.me[0] });
    lastSub.current = sub;
    if (sub) auth.confirmed();
  }, [sub, queryClient, auth]);

  let page: ReactNode;
  if (route.name === "callback") {
    page = <CallbackPage />;
  } else if (route.name === "logout") {
    page = <SignedOutPage />;
  } else if (route.name === "design") {
    page = (
      <LoadBoundary what="the design system">
        <Suspense fallback={<PageLoading>Loading the design system</PageLoading>}>
          <DesignSpecimen />
        </Suspense>
      </LoadBoundary>
    );
  } else if (route.name === "not_found" || (route.name === "settings" && !knownSection)) {
    page = (
      <PageState title="This page doesn’t exist" action={<a className="bp-btn" data-variant="primary" href="/">Go to the inbox</a>}>
        Check the link for a typo.
      </PageState>
    );
  } else if (auth.mode === "misconfigured") {
    page = <MisconfiguredPage problems={auth.problems} />;
  } else if (me.phase === "loading" || bareSettings) {
    page = (
      <PageLoading>
        Loading Blueprint Mail
      </PageLoading>
    );
  } else if (me.phase === "unauthenticated") {
    if (auth.mode === "cognito") {
      page = auth.isRedirecting() ? (
        <PageLoading>
          Opening sign-in
        </PageLoading>
      ) : (
        <SignInPage />
      );
    } else {
      page = (
        <PageState title="Local sign-in didn’t work" art="scene" tabTitle="Sign in" action={<Button onClick={retry}>Try again</Button>}>
          The local mail API didn’t accept this session. Restart the app with VITE_LOCAL_DEV_USER set to a seeded user, such
          as alice.
        </PageState>
      );
    }
  } else if (me.phase === "forbidden") {
    page = <NoAccessPage onRetry={retry} />;
  } else if (me.phase === "error") {
    page = (
      <PageState title={me.title} action={<Button onClick={retry}>Try again</Button>}>
        {me.message}
      </PageState>
    );
  } else if (route.name === "ses") {
    page = <SesRedirect mailboxId={route.mailboxId} sesMessageId={route.sesMessageId} />;
  } else if (route.name === "settings" && settingsSection) {
    page = <InboxScreen me={me.me} page={{ kind: "settings", section: settingsSection }} slots={slots} />;
  } else if (route.name === "inbox") {
    page = (
      <InboxScreen
        me={me.me}
        page={{ kind: "inbox", mailboxId: route.mailboxId, conversationId: route.conversationId }}
        slots={slots}
      />
    );
  }

  return <TooltipProvider>{page}</TooltipProvider>;
}
