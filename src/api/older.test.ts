import { afterEach, describe, expect, it, vi } from "vitest";
import { detail, message, summary } from "@/test/fixtures";
import { testClient } from "@/test/render";
import { applySummary, updateConversation } from "./cache";
import { api } from "./client";
import { loadOlder, mergeMessages, shownMessages, type OlderMessages } from "./older";
import { keys } from "./queries";
import type { ConversationDetail, MessagePage, MessageView } from "./types";

/** Message n of a conversation, one minute apart. */
const m = (n: number, over: Partial<MessageView> = {}) =>
  message({ id: `m${String(n).padStart(2, "0")}`, date: new Date(Date.UTC(2026, 11, 1, 9, n)).toISOString(), ...over });
const range = (from: number, to: number) => Array.from({ length: to - from + 1 }, (_, i) => m(from + i));

const cursorBefore = (n: number) => `before-${n}`;

/** A server with messages 1..total whose pages (and conversation) hold `size` messages. */
function server(total: number, size: number) {
  let all = range(1, total);
  const pageEnding = (last: number): MessagePage => {
    const first = Math.max(1, last - size + 1);
    return { messages: all.slice(first - 1, last), ...(first > 1 ? { olderMessagesCursor: cursorBefore(first) } : {}) };
  };
  return {
    conversation(): ConversationDetail {
      const p = pageEnding(all.length);
      return detail({ id: "c1", messages: p.messages, messageCount: all.length, ...(p.olderMessagesCursor ? { olderMessagesCursor: p.olderMessagesCursor } : {}) });
    },
    arrive(n: number) {
      all = range(1, all.length + n);
    },
    spy: vi.spyOn(api, "messagePage").mockImplementation(async (_box, _id, before) => pageEnding(Number(before.replace("before-", "")) - 1)),
  };
}

const ids = (list: MessageView[]) => list.map((x) => Number(x.id.slice(1)));
const olderOf = (qc: ReturnType<typeof testClient>) => qc.getQueryData<OlderMessages>(keys.older("hello", "c1"));

afterEach(() => vi.restoreAllMocks());

describe("mergeMessages", () => {
  it("orders by date then id, keeps each message once, and prefers the later copy", () => {
    const merged = mergeMessages([m(3), m(1)], [m(2), m(3, { sendStatus: "delivered" })]);
    expect(ids(merged)).toEqual([1, 2, 3]);
    expect(merged[2]?.sendStatus).toBe("delivered");
  });
});

describe("loading older messages", () => {
  it("shows the conversation alone when nothing was left out", () => {
    const c = detail({ messages: range(1, 3) });
    expect(shownMessages(c, undefined)).toEqual({ messages: c.messages, more: false, gap: false });
  });

  it("prepends pages until the start of the conversation", async () => {
    const s = server(12, 5);
    const qc = testClient();
    const c = s.conversation();
    expect(shownMessages(c, undefined)).toMatchObject({ more: true, gap: false });
    expect(ids(c.messages)).toEqual([8, 9, 10, 11, 12]);

    expect(await loadOlder(qc, c)).toBe(5);
    expect(ids(shownMessages(c, olderOf(qc)).messages)).toEqual(range(3, 12).map((x) => Number(x.id.slice(1))));
    expect(await loadOlder(qc, c)).toBe(2);
    const shown = shownMessages(c, olderOf(qc));
    expect(ids(shown.messages)).toEqual(ids(range(1, 12)));
    expect(shown.more).toBe(false);
    expect(await loadOlder(qc, c)).toBe(0);
    expect(s.spy).toHaveBeenCalledTimes(2);
  });

  it("fills the gap when new messages push some out of the conversation's newest page", async () => {
    const s = server(12, 5);
    const qc = testClient();
    await loadOlder(qc, s.conversation());
    s.arrive(2);
    const later = s.conversation();
    expect(ids(later.messages)).toEqual([10, 11, 12, 13, 14]);
    // Messages 8 and 9 left the conversation's page; until they load, the view says so.
    const before = shownMessages(later, olderOf(qc));
    expect(before.gap).toBe(true);
    expect(ids(before.messages)).not.toContain(8);

    expect(await loadOlder(qc, later)).toBe(2);
    const after = shownMessages(later, olderOf(qc));
    expect(after).toMatchObject({ gap: false, more: true });
    expect(ids(after.messages)).toEqual(ids(range(3, 14)));
  });

  it("isn't touched by status changes, new summaries or a refetched conversation", async () => {
    const s = server(12, 5);
    const qc = testClient();
    const c = s.conversation();
    qc.setQueryData(keys.detail("hello", "c1"), c);
    await loadOlder(qc, c);
    const loaded = olderOf(qc);

    updateConversation(qc, { mailboxId: "hello", id: "c1" }, (x) => ({ ...x, status: "resolved" }));
    applySummary(qc, summary({ id: "c1", version: 9, status: "waiting" }));
    await qc.invalidateQueries({ queryKey: keys.conversations });
    expect(olderOf(qc)).toBe(loaded);
    expect(qc.getQueryData<ConversationDetail>(keys.detail("hello", "c1"))?.status).toBe("waiting");
  });
});
