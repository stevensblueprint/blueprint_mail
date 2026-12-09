import { describe, expect, it } from "vitest";
import { summary } from "@/test/fixtures";
import { tally } from "./counts";

describe("tally", () => {
  it("counts a conversation in Trash nowhere, even while a cached sample still holds it", () => {
    const counts = tally([
      summary({ id: "c1", unread: true, status: "needs_response" }),
      summary({ id: "c2", unread: true, status: "needs_response", trashedAt: "2026-12-08T15:00:00.000Z" }),
      summary({ id: "c3", mailboxId: "npo", trashedAt: "2026-12-08T15:00:00.000Z" }),
    ]);
    expect(counts.all).toMatchObject({ total: 1, unread: 1, needsResponse: 1 });
    expect(counts.byMailbox).toEqual({ hello: { total: 1, unread: 1, needsResponse: 1, truncated: false } });
  });
});
