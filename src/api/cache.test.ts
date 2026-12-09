import type { InfiniteData } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { summary } from "@/test/fixtures";
import { testClient } from "@/test/render";
import { applySummary } from "./cache";
import { flattenPages, keys } from "./queries";
import { purgeDate } from "@/lib/format";
import type { ListConversationsResponse } from "./types";

type ListData = InfiniteData<ListConversationsResponse, string | undefined>;
const NEEDS = keys.list({ view: "needs_response", q: "" });
const RESOLVED = keys.list({ view: "resolved", q: "" });

function seed() {
  const qc = testClient();
  qc.setQueryData<ListData>(NEEDS, { pages: [{ conversations: [summary()] }], pageParams: [undefined] }, { updatedAt: 1_000 });
  qc.setQueryData<ListData>(RESOLVED, { pages: [{ conversations: [summary({ id: "c9" })] }], pageParams: [undefined] }, { updatedAt: 1_000 });
  return qc;
}

const state = (qc: ReturnType<typeof testClient>, key: readonly unknown[]) => qc.getQueryCache().find({ queryKey: key, exact: true })!.state;

describe("cache patches", () => {
  it("updates the row where it is cached and leaves other lists untouched", () => {
    const qc = seed();
    const before = qc.getQueryData(RESOLVED);
    applySummary(qc, summary({ status: "resolved", version: 4 }));
    expect(qc.getQueryData<ListData>(NEEDS)?.pages[0]?.conversations[0]?.status).toBe("resolved");
    expect(qc.getQueryData(RESOLVED)).toBe(before);
  });

  it("keeps a list invalidated (so it refetches when shown) and keeps its fetch time", async () => {
    const qc = seed();
    await qc.invalidateQueries({ queryKey: keys.conversations, refetchType: "none" });
    applySummary(qc, summary({ status: "resolved", version: 4 }));
    await Promise.resolve();
    expect(state(qc, NEEDS).isInvalidated).toBe(true);
    expect(state(qc, NEEDS).dataUpdatedAt).toBe(1_000);
    expect(state(qc, RESOLVED).isInvalidated).toBe(true);
  });

  it("adds trashedAt when a conversation moves to Trash and takes it away on restore, in lists and the thread", () => {
    const qc = seed();
    qc.setQueryData(keys.detail("hello", "c1"), { ...summary(), messages: [], history: [] });
    const trashedAt = "2026-12-09T23:00:00.000Z";
    applySummary(qc, summary({ version: 4, trashedAt }));
    expect(qc.getQueryData<ListData>(NEEDS)?.pages[0]?.conversations[0]?.trashedAt).toBe(trashedAt);
    expect(qc.getQueryData<{ trashedAt?: string }>(keys.detail("hello", "c1"))?.trashedAt).toBe(trashedAt);
    applySummary(qc, summary({ version: 5 }));
    expect(qc.getQueryData<ListData>(NEEDS)?.pages[0]?.conversations[0]).not.toHaveProperty("trashedAt");
    expect(qc.getQueryData(keys.detail("hello", "c1"))).not.toHaveProperty("trashedAt");
  });

  it("shows a cached row only where it now belongs: out of the inbox once trashed, in Trash until restored", () => {
    const data: ListData = {
      pages: [{ conversations: [summary(), summary({ id: "c2", trashedAt: "2026-12-08T15:00:00.000Z" })] }, { conversations: [summary()] }],
      pageParams: [undefined, "next"],
    };
    expect(flattenPages(data).items.map((c) => c.id)).toEqual(["c1"]);
    expect(flattenPages(data, true).items.map((c) => c.id)).toEqual(["c2"]);
  });

  it("names the day the daily purge deletes a trashed conversation", () => {
    const now = Date.parse("2026-12-09T12:00:00.000Z");
    // Due 2027-01-08T07:00Z: that morning's 08:00 UTC run takes it.
    expect(purgeDate("2026-12-09T07:00:00.000Z", now)).toBe("Jan 8, 2027");
    // Due 2027-01-08T23:00Z: after that day's run, so the next one.
    expect(purgeDate("2026-12-09T23:00:00.000Z", now)).toBe("Jan 9, 2027");
    expect(purgeDate("2026-11-01T07:00:00.000Z", now)).toBe("Dec 1");
  });

  it("never lets an older version overwrite a newer one", () => {
    const qc = seed();
    applySummary(qc, summary({ status: "waiting", version: 9 }));
    applySummary(qc, summary({ status: "resolved", version: 8 }));
    expect(qc.getQueryData<ListData>(NEEDS)?.pages[0]?.conversations[0]?.status).toBe("waiting");
  });
});
