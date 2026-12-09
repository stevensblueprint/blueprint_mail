import type { InfiniteData } from "@tanstack/react-query";
import { describe, expect, it } from "vitest";
import { summary } from "@/test/fixtures";
import { testClient } from "@/test/render";
import { applySummary } from "./cache";
import { keys } from "./queries";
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

  it("never lets an older version overwrite a newer one", () => {
    const qc = seed();
    applySummary(qc, summary({ status: "waiting", version: 9 }));
    applySummary(qc, summary({ status: "resolved", version: 8 }));
    expect(qc.getQueryData<ListData>(NEEDS)?.pages[0]?.conversations[0]?.status).toBe("waiting");
  });
});
