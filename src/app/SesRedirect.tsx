import { useEffect } from "react";
import { useQuery } from "@tanstack/react-query";
import { ApiFailure } from "@/api/client";
import { sesLocationQuery } from "@/api/queries";
import { Button } from "@/design";
import { inboxPath, useLocation } from "@/lib/router";
import { PageLoading, PageState } from "./PageState";
import { errorMessage } from "./hooks";

/**
 * /m/{mailboxId}/ses/{sesMessageId}: the Discord "Open email" link. Looks up which conversation
 * the email was filed under and replaces this URL with it, so Back skips the redirect.
 */
export function SesRedirect({ mailboxId, sesMessageId }: { mailboxId: string; sesMessageId: string }) {
  const { navigate } = useLocation();
  const q = useQuery({ ...sesLocationQuery(mailboxId, sesMessageId), retry: false });
  const loc = q.data;

  // Leaving this page is a change to the URL (outside React), so it happens after render.
  useEffect(() => {
    if (loc) navigate(inboxPath(loc.mailboxId, { mailboxId: loc.mailboxId, id: loc.conversationId }), { replace: true });
  }, [loc, navigate]);

  const retry = (
    <Button onClick={() => void q.refetch()} disabled={q.isFetching}>
      Try again
    </Button>
  );
  if (q.isPending || loc) {
    return <PageLoading>Opening the email</PageLoading>;
  }
  if (q.error instanceof ApiFailure && q.error.status === 404) {
    return (
      <PageState title="This email isn’t in Blueprint Mail yet" action={retry}>
        New email usually shows up within a few seconds. Try again in a minute.
      </PageState>
    );
  }
  return (
    <PageState title="Couldn’t open this email" action={retry}>
      {errorMessage(q.error)}
    </PageState>
  );
}
