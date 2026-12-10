import { describe, expect, it } from "vitest";
import { senderLabel } from "./parts";

// "Sent as" must match the From name the API writes (sender.ts senderName), which uses the
// configured sender organisation (Me.senderOrganization), not the mailbox's display name (the local
// Design mailbox is "Stevens Blueprint Design"; its mail still goes out as "Alice Ng (Stevens Blueprint)").
// Expected values are worked by hand from the API's rules, not computed with the same code.

describe("senderLabel", () => {
  it("names the configured organisation, whatever the mailbox is called", () => {
    expect(senderLabel("Alice Ng", "Stevens Blueprint")).toBe("Alice Ng (Stevens Blueprint)");
    expect(senderLabel("Alice Ng", "Hoboken Coders")).toBe("Alice Ng (Hoboken Coders)");
  });

  it("is the organisation alone when the name is blank or already includes it", () => {
    expect(senderLabel("", "Hoboken Coders")).toBe("Hoboken Coders");
    expect(senderLabel("  \t ", "Hoboken Coders")).toBe("Hoboken Coders");
    expect(senderLabel("Hoboken Coders Events", "Hoboken Coders")).toBe("Hoboken Coders");
    // Only the configured organisation counts: the default name is just part of the member's name here.
    expect(senderLabel("Stevens Blueprint Events", "Hoboken Coders")).toBe("Stevens Blueprint Events (Hoboken Coders)");
  });

  it("turns what a From header can't carry into spaces, as the API does", () => {
    expect(senderLabel('Alice "Al" <Ng>', "Hoboken Coders")).toBe("Alice Al Ng (Hoboken Coders)");
    expect(senderLabel("Ng, Alice; (VP) a@b:c [x]\\y", "Hoboken Coders")).toBe("Ng Alice VP a b c x y (Hoboken Coders)");
    expect(senderLabel("Alice\u0000\u001f\u007fNg", "Hoboken Coders")).toBe("Alice Ng (Hoboken Coders)");
    // The API's set stops at U+007F, so a C1 control such as U+0085 stays in the name.
    expect(senderLabel("Alice\u0085Ng", "Hoboken Coders")).toBe("Alice\u0085Ng (Hoboken Coders)");
  });

  it("keeps the first 64 characters of the name, after cleaning", () => {
    const long = "A".repeat(70);
    expect(senderLabel(long, "Hoboken Coders")).toBe(`${"A".repeat(64)} (Hoboken Coders)`);
    // Cleaning first: 63 letters, a quote turned space, then more letters; the cut lands after the space
    // and the trailing space is not trimmed again, matching senderName().
    expect(senderLabel(`${"B".repeat(63)}"CCCC`, "Hoboken Coders")).toBe(`${"B".repeat(63)}  (Hoboken Coders)`);
  });
});
