// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { me } from "@/test/fixtures";
import {
  bodyForSend,
  checkLink,
  countFillIns,
  fillInNames,
  fillInsToText,
  fillKnown,
  fillKnownHtml,
  joinSubject,
  knownFillIns,
  splitFillIns,
  theirFirstName,
  toFillIns,
  UnfilledFillIns,
} from "./fillins";

describe("toFillIns", () => {
  it("turns each [fill-in] in a template into a chip span, keeping the text around it", () => {
    expect(toFillIns("<p>Hi [their name], about [organization].</p>")).toBe(
      '<p>Hi <span data-fill-in="their name">[their name]</span>, about <span data-fill-in="organization">[organization]</span>.</p>',
    );
  });

  it("leaves text without brackets, and brackets split across paragraphs, alone", () => {
    expect(toFillIns("<p>[open</p><p>close]</p>")).toBe("<p>[open</p><p>close]</p>");
    expect(toFillIns("<p>a [b<br>c] d</p>")).toBe("<p>a [b<br>c] d</p>");
  });

  // Formatting inside or around a placeholder must not hide it from the chip conversion.
  it("finds a fill-in whose brackets and words sit in different formatting", () => {
    expect(countFillIns(toFillIns("<p>For [<strong>organization</strong>], thanks.</p>"))).toBe(1);
    expect(toFillIns("<p>For [<strong>organization</strong>], thanks.</p>")).toBe(
      '<p>For <span data-fill-in="organization">[organization]</span>, thanks.</p>',
    );
    const split = toFillIns("<p>Hello <strong>[their</strong> <em>team]</em>, and <a href=\"https://example.org\">[link</a>].</p>");
    expect(fillInNames(split)).toEqual(["their team", "link"]);
    expect(split).toContain("Hello ");
    expect(split).toContain(", and ");
    const outside = split.replace(/<span data-fill-in="[^"]*">\[[^\]]*\]<\/span>/g, "");
    expect(outside).not.toMatch(/[[\]]/);
  });

  it("finds several fill-ins in one run of text, and keeps chips already there", () => {
    const html = toFillIns('<p><em>[a]</em> and [<u>b</u>] or <span data-fill-in="c">[c]</span> [d]</p>');
    expect(fillInNames(html)).toEqual(["a", "b", "c", "d"]);
  });
});

describe("sending refuses unfilled fill-ins", () => {
  const chip = '<span data-fill-in="organization">[organization]</span>';

  it("throws instead of returning a body with a chip in it", () => {
    expect(() => bodyForSend(`<p>Hi ${chip} and ${chip}</p>`)).toThrow(UnfilledFillIns);
    const thrown = (() => {
      try {
        return bodyForSend(`<p>${chip}${chip}</p>`);
      } catch (err) {
        return err;
      }
    })();
    expect(thrown).toMatchObject({ name: "UnfilledFillIns", count: 2 });
  });

  it("sends brackets the member typed, which are only text", () => {
    expect(bodyForSend("<p>See note [1] and [their name].</p>")).toBe("<p>See note [1] and [their name].</p>");
  });

  it("counts chips, and turns them back into [text] for a template", () => {
    expect(countFillIns(`<p>${chip} [1]</p>`)).toBe(1);
    expect(fillInsToText(`<p>${chip}</p>`)).toBe("<p>[organization]</p>");
  });
});

describe("the send check knows the template's own fill-ins", () => {
  it("refuses a template fill-in left as plain text, whatever formatting is around it", () => {
    expect(() => bodyForSend("<p>For [organization], thanks.</p>", ["organization"])).toThrow(UnfilledFillIns);
    expect(() => bodyForSend("<p>For [<strong>Organization</strong> ], thanks.</p>", ["organization"])).toThrow(UnfilledFillIns);
    expect(() => bodyForSend("<p>For <em>[</em>organization]</p>", ["organization"])).toThrow(UnfilledFillIns);
  });

  it("sends brackets that aren't one of the template's fill-ins", () => {
    expect(bodyForSend("<p>Budget is [TBD].</p>", ["organization"])).toBe("<p>Budget is [TBD].</p>");
    expect(bodyForSend("<p>[organ</p><p>ization]</p>", ["organization"])).toBe("<p>[organ</p><p>ization]</p>");
  });
});

describe("subject fill-ins", () => {
  it("splits a subject at its fill-ins and joins it once they're filled", () => {
    const parts = splitFillIns("Blueprint Partnership with [organization]");
    expect(parts).toEqual([{ text: "Blueprint Partnership with " }, { fillIn: "organization" }]);
    expect(joinSubject(parts)).toBeUndefined();
    expect(joinSubject([parts[0]!, { text: "Harbor Food Bank" }])).toBe("Blueprint Partnership with Harbor Food Bank");
  });
});

describe("checkLink", () => {
  it("accepts an https link, adding https:// to a bare address", () => {
    expect(checkLink(" https://cal.example.com/ana ")).toEqual({ link: "https://cal.example.com/ana" });
    expect(checkLink("cal.example.com/ana")).toEqual({ link: "https://cal.example.com/ana" });
  });

  it.each(["http://cal.example.com", "https://me:pw@cal.example.com", "https://cal example.com", "next week", "javascript:alert(1)", ""])(
    "refuses %j",
    (bad) => {
      expect(checkLink(bad)).toHaveProperty("problem");
    },
  );
});

describe("fillKnown", () => {
  const known = { "your name": "Ana Ruiz", "your role": "VP of Outreach", "their name": "Priya" };

  it("fills the sender's name and role and the recipient's first name, ignoring case", () => {
    expect(fillKnown("Hi [their name], I’m [your name], the [Your Role].", known)).toBe("Hi Priya, I’m Ana Ruiz, the VP of Outreach.");
  });

  it("leaves every other fill-in, and any it has no answer for", () => {
    expect(fillKnown("[their name] at [organization]: [link] from [your role]", { "your name": "Ana" })).toBe(
      "[their name] at [organization]: [link] from [your role]",
    );
  });

  it("escapes values for a body but not for a subject", () => {
    const odd = { "your name": "Ana <b>" };
    expect(fillKnownHtml("<p>[your name]</p>", odd)).toBe("<p>Ana &#60;b&#62;</p>");
    expect(fillKnown("From [your name]", odd)).toBe("From Ana <b>");
  });
});

const to = (name?: string) => ({ address: "someone@example.org", name });

describe("theirFirstName", () => {
  it("takes the first word of a person's display name", () => {
    expect(theirFirstName(to("Priya Raman"))).toBe("Priya");
    expect(theirFirstName(to("Jean-Luc Martin"))).toBe("Jean-Luc");
    expect(theirFirstName(to("Siobhán O’Brien"))).toBe("Siobhán");
    expect(theirFirstName(to("“Nadia Haddad”"))).toBe("Nadia");
  });

  it("gives nothing without a display name", () => {
    expect(theirFirstName(undefined)).toBeUndefined();
    expect(theirFirstName(to())).toBeUndefined();
    expect(theirFirstName(to("  "))).toBeUndefined();
    expect(theirFirstName({ address: "priya@example.org", name: "priya@example.org" })).toBeUndefined();
  });

  it.each(["Harbor Food Bank", "Grants Desk", "Riverside Tutoring Center", "NASA", "Acme Inc.", "Events Team", "Partners & Friends", "Room 204"])(
    "gives nothing for %j, which reads like an organisation or a shared inbox",
    (name) => {
      expect(theirFirstName(to(name))).toBeUndefined();
    },
  );

  it.each(["priya raman", "Raman, Priya", "J. Raman", "Ana Maria de la Cruz Lopez"])("gives nothing for %j, which isn't first-name-first", (name) => {
    expect(theirFirstName(to(name))).toBeUndefined();
  });
});

describe("knownFillIns", () => {
  it("uses the profile, and leaves the role out when there is none", () => {
    expect(knownFillIns(me, { address: "p@example.org", name: "Priya Raman" })).toEqual({
      "your name": "Alice Example",
      "your role": "VP of Outreach",
      "their name": "Priya",
    });
    const noRole = { ...me, profile: { ...me.profile, role: undefined } };
    expect(knownFillIns(noRole, undefined)["your role"]).toBeUndefined();
  });
});
