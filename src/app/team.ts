import { useCallback, useMemo } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { keys, teamQuery } from "@/api/queries";
import type { Address, TeamMember } from "@/api/types";

/** A failed photo asks for fresh links at most this often, however many avatars fail together. */
const REFRESH_GAP_MS = 60_000;
let lastRefresh = 0;

/** The avatar identity of an E-Board member: initials and tint come from the name and sub. */
export function memberPerson(m: { sub: string; name: string }): Address {
  return { address: `${m.sub}@blueprint`, name: m.name };
}

/**
 * Everyone on the E-Board with a profile, by sub, for photos beside the mail they sent and the
 * changes they made. `onPhotoError` fetches fresh photo links (they expire after about an hour).
 */
export function useTeam(): { member: (sub: string | undefined) => TeamMember | undefined; onPhotoError: () => void } {
  const qc = useQueryClient();
  const team = useQuery(teamQuery()).data;
  const bySub = useMemo(() => new Map((team ?? []).map((m) => [m.sub, m])), [team]);
  const member = useCallback((sub: string | undefined) => (sub ? bySub.get(sub) : undefined), [bySub]);
  const onPhotoError = useCallback(() => {
    const now = Date.now();
    if (now - lastRefresh < REFRESH_GAP_MS) return;
    lastRefresh = now;
    void qc.invalidateQueries({ queryKey: keys.team });
    void qc.invalidateQueries({ queryKey: keys.me });
  }, [qc]);
  return { member, onPhotoError };
}
