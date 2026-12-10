import { MutationCache, QueryCache, QueryClient } from "@tanstack/react-query";
import { applySummary } from "./cache";
import { ApiFailure } from "./client";
import { keys, retryTransient } from "./queries";
import type { ConversationDetail } from "./types";

function isDetail(queryKey: readonly unknown[]): boolean {
  return queryKey[0] === "conversations" && queryKey[1] === "detail";
}

/**
 * The app's one query client. In memory only: there is no persister, so mail never reaches
 * IndexedDB or localStorage and is gone when the tab closes.
 *
 * - Opening a conversation marks it read on the server; the fetched detail updates its list row
 *   and the counts straight away.
 * - A 401 or 403 from any read or write re-checks /me, which is what moves the app to the sign-in
 *   or no-access page.
 */
export function createQueryClient(): QueryClient {
  let client: QueryClient;
  const recheckSession = (err: unknown, key?: readonly unknown[]) => {
    if (err instanceof ApiFailure && (err.status === 401 || err.status === 403) && key?.[0] !== "me") {
      void client.invalidateQueries({ queryKey: keys.me });
    }
  };
  client = new QueryClient({
    queryCache: new QueryCache({
      onSuccess: (data, query) => {
        if (isDetail(query.queryKey)) applySummary(client, data as ConversationDetail);
      },
      onError: (err, query) => recheckSession(err, query.queryKey),
    }),
    mutationCache: new MutationCache({
      onError: (err) => recheckSession(err),
    }),
    defaultOptions: {
      queries: {
        retry: retryTransient,
        refetchOnWindowFocus: true,
        refetchOnReconnect: true,
        refetchIntervalInBackground: false,
        gcTime: 10 * 60_000,
      },
      mutations: { retry: false },
    },
  });
  return client;
}
