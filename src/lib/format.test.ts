import { describe, expect, it } from "vitest";
import { AVATAR_TINTS, avatarTint, countText, dayBucket, groupByDay, initials, listText, plural, pluralForm, spokenCount } from "./format";

// Built with the local-time Date constructor, so the tests hold in any time zone.
const local = (y: number, m: number, d: number, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const iso = (t: number) => new Date(t).toISOString();
const item = (id: string, t: number) => ({ id, at: iso(t) });

describe("dayBucket", () => {
  const now = local(2026, 12, 8, 9, 30);

  it("puts anything since local midnight in Today, including a clock a little ahead", () => {
    expect(dayBucket(iso(local(2026, 12, 8, 0, 0)), now)).toBe("today");
    expect(dayBucket(iso(local(2026, 12, 8, 9, 29)), now)).toBe("today");
    expect(dayBucket(iso(local(2026, 12, 8, 10, 0)), now)).toBe("today");
  });

  it("uses the calendar day, not 24 hours", () => {
    expect(dayBucket(iso(local(2026, 12, 7, 23, 59)), now)).toBe("yesterday");
    expect(dayBucket(iso(local(2026, 12, 7, 0, 0)), now)).toBe("yesterday");
    expect(dayBucket(iso(local(2026, 12, 6, 23, 59)), now)).toBe("earlier");
  });

  it("crosses month and year boundaries", () => {
    const jan1 = local(2027, 1, 1, 8);
    expect(dayBucket(iso(local(2026, 12, 31, 22)), jan1)).toBe("yesterday");
    expect(dayBucket(iso(local(2026, 12, 30, 22)), jan1)).toBe("earlier");
  });

  it("treats an unreadable timestamp as Earlier", () => {
    expect(dayBucket("not a date", now)).toBe("earlier");
  });
});

describe("groupByDay", () => {
  const now = local(2026, 12, 8, 15);

  it("returns Today, Yesterday, Earlier in order, keeps order inside a section and drops empty ones", () => {
    const items = [
      item("a", local(2026, 12, 8, 14)),
      item("b", local(2026, 12, 8, 9)),
      item("c", local(2026, 12, 1)),
      item("d", local(2026, 12, 7, 18)),
    ];
    const groups = groupByDay(items, (i) => i.at, now);
    expect(groups.map((g) => [g.bucket, g.items.map((i) => i.id)])).toEqual([
      ["today", ["a", "b"]],
      ["yesterday", ["d"]],
      ["earlier", ["c"]],
    ]);
  });

  it("returns no sections for an empty list", () => {
    expect(groupByDay([], () => "", now)).toEqual([]);
  });
});

describe("avatarTint", () => {
  it("is stable and ignores case and surrounding spaces", () => {
    const a = avatarTint("priya@harborlight.example.org");
    expect(avatarTint("priya@harborlight.example.org")).toBe(a);
    expect(avatarTint("  Priya@HarborLight.example.org ")).toBe(a);
  });

  it("always names one of the tint tokens", () => {
    for (const s of ["", "a", "marcus@northfieldarts.example.org", "x".repeat(500)]) {
      const t = avatarTint(s);
      expect(Number.isInteger(t)).toBe(true);
      expect(t).toBeGreaterThanOrEqual(1);
      expect(t).toBeLessThanOrEqual(AVATAR_TINTS);
    }
  });

  it("spreads different people across the palette", () => {
    const people = [
      "priya@harborlight.example.org",
      "marcus@northfieldarts.example.org",
      "jordan@quarrysoftware.example.com",
      "no-reply@account.example.com",
      "rosa@example.org",
      "dana@example.org",
      "alice@example.edu",
      "bob@example.edu",
      "events@lumenworks.example.com",
      "erin@example.edu",
      "team@riverside.example.org",
      "kai@example.com",
    ];
    expect(new Set(people.map(avatarTint)).size).toBeGreaterThanOrEqual(5);
  });
});

describe("initials", () => {
  it("uses the first and last word, skipping emoji and suffixes", () => {
    expect(initials({ address: "zoe@example.com", name: "🦊 Zoë Ångström-Nakamura 🌸" })).toBe("ZN");
    expect(initials({ address: "a@example.com", name: "Alexandria Montgomery-Featherstonehaugh III" })).toBe("AF");
    expect(initials({ address: "a@example.com", name: "Martin Luther King Jr." })).toBe("MK");
    expect(initials({ address: "jo@example.com", name: "Jo" })).toBe("JO");
    expect(initials({ address: "phuong@example.org", name: "Nguyễn Thị Phượng" })).toBe("NP");
  });

  it("never splits a character and falls back to the address, then to ?", () => {
    expect(initials({ address: "émilie.durand@example.org" })).toBe("ÉD");
    expect(initials({ address: "x@example.org", name: "🦊🌸" })).toBe("X");
    expect(initials({ address: "@example.org", name: "🦊" })).toBe("?");
  });
});

describe("plural", () => {
  it("uses the singular only for exactly one", () => {
    expect(plural(1, "conversation", "conversations")).toBe("1 conversation");
    expect(plural(0, "conversation", "conversations")).toBe("0 conversations");
    expect(plural(2, "conversation", "conversations")).toBe("2 conversations");
    expect(plural(21, "conversation", "conversations")).toBe("21 conversations");
  });

  it("treats a fraction as plural, as English does", () => {
    expect(plural(1.5, "file", "files")).toBe("1.5 files");
  });

  it("treats a text count such as 100+ as plural", () => {
    expect(plural("100+", "conversation", "conversations")).toBe("100+ conversations");
    expect(plural("1+", "conversation", "conversations")).toBe("1+ conversations");
  });

  it("picks verb forms without the count", () => {
    expect(pluralForm(1, "needs", "need")).toBe("needs");
    expect(pluralForm(3, "needs", "need")).toBe("need");
    expect(pluralForm(1, "wasn’t", "weren’t")).toBe("wasn’t");
    expect(pluralForm(2, "wasn’t", "weren’t")).toBe("weren’t");
  });
});

describe("listText", () => {
  it("joins with and, without a comma before it", () => {
    expect(listText([])).toBe("");
    expect(listText(["a"])).toBe("a");
    expect(listText(["a", "b"])).toBe("a and b");
    expect(listText(["a", "b", "c"])).toBe("a, b and c");
  });
});

describe("countText and spokenCount", () => {
  it("shows an exact count as it is", () => {
    expect(countText(55)).toBe("55");
    expect(spokenCount(55)).toBe("55");
  });

  it("marks a lower bound N+ and reads it as at least N", () => {
    expect(countText(55, true)).toBe("55+");
    expect(spokenCount(55, true)).toBe("at least 55");
  });
});
