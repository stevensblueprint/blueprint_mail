import { describe, expect, it } from "vitest";
import { invalidMessage, mergeRecipients, parseRecipients } from "./recipients";

describe("parseRecipients", () => {
  it("splits a pasted list with names, quotes and mixed separators", () => {
    const r = parseRecipients(
      'Priya Raman <Priya@Harborlight.example.org>, "Lee, Marcus" <marcus@northfieldarts.example.org>; jordan@quarrysoftware.example.com\nmailto:dana@example.org',
    );
    expect(r.invalid).toEqual([]);
    expect(r.valid).toEqual([
      { address: "priya@harborlight.example.org", name: "Priya Raman" },
      { address: "marcus@northfieldarts.example.org", name: "Lee, Marcus" },
      { address: "jordan@quarrysoftware.example.com" },
      { address: "dana@example.org" },
    ]);
  });

  it("reports pieces that are not addresses", () => {
    const r = parseRecipients("bob@, alice@example.org nobody Name <x@y>");
    expect(r.valid).toEqual([{ address: "alice@example.org" }]);
    expect(r.invalid).toEqual(["bob@", "nobody Name <x@y>"]);
  });

  it("returns nothing for blank text", () => {
    expect(parseRecipients("  ,; ")).toEqual({ valid: [], invalid: [] });
  });
});

describe("mergeRecipients", () => {
  it("skips addresses already present, ignoring case", () => {
    expect(mergeRecipients([{ address: "a@example.org" }], [{ address: "A@example.org" }, { address: "b@example.org" }])).toEqual([
      { address: "a@example.org" },
      { address: "b@example.org" },
    ]);
  });
});

describe("invalidMessage", () => {
  it("uses the singular for one entry", () => {
    expect(invalidMessage(["rosa@"])).toBe("“rosa@” isn’t an email address.");
  });

  it("joins two or three entries with the plural verb", () => {
    expect(invalidMessage(["a@", "b@"])).toBe("“a@” and “b@” aren’t email addresses.");
    expect(invalidMessage(["a@", "b@", "c@"])).toBe("“a@”, “b@” and “c@” aren’t email addresses.");
  });

  it("counts entries past the third instead of dropping them", () => {
    expect(invalidMessage(["a@", "b@", "c@", "d@", "e@"])).toBe("“a@”, “b@”, “c@” and 2 more aren’t email addresses.");
  });
});
