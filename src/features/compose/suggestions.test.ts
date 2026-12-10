import { describe, expect, it } from "vitest";
import { fillInKind, nextWeekdays, orgFromDomain, suggestFor, type SuggestionSources } from "./suggestions";

// Wednesday, December 9, 2026, mid-morning.
const now = new Date(2026, 11, 9, 10, 30);
const base: SuggestionSources = { to: [], cc: [], participants: [], now };

describe("fillInKind", () => {
  it("reads what each starter template's fill-in asks for", () => {
    expect(fillInKind("their name")).toBe("name");
    expect(fillInKind("Organization")).toBe("organization");
    expect(fillInKind("company")).toBe("organization");
    expect(fillInKind("link")).toBe("link");
    expect(fillInKind("day and time")).toBe("dayTime");
    expect(fillInKind("month")).toBe("month");
    expect(fillInKind("academic year")).toBe("academicYear");
    expect(fillInKind("one specific thing about their work")).toBe("text");
    expect(fillInKind("event")).toBe("text");
  });
});

describe("suggestFor", () => {
  it("offers the recipients' first names, people only", () => {
    const s = suggestFor("their name", {
      ...base,
      to: [{ address: "grants@harbor.example.org", name: "Grants Desk" }, { address: "priya@harbor.example.org", name: "Priya Raman" }],
      cc: [{ address: "luis@harbor.example.org", name: "Luis Ortega" }],
    });
    expect(s).toEqual({ kind: "name", question: "Their first name?", options: ["Priya", "Luis"] });
  });

  it("offers an organisation named in the conversation, then one read from the domain", () => {
    const s = suggestFor("organization", {
      ...base,
      to: [{ address: "priya@harbor-food-bank.example.org", name: "Priya Raman" }],
      participants: [{ address: "hello@harbor-food-bank.example.org", name: "Harbor Food Bank" }],
    });
    expect(s.question).toBe("Which organization?");
    expect(s.options).toEqual(["Harbor Food Bank"]);
    expect(suggestFor("company", { ...base, to: [{ address: "ana@riverside.example.org" }] })).toMatchObject({
      question: "Which company?",
      options: ["Riverside"],
    });
  });

  it("offers nothing for a personal mail address", () => {
    expect(suggestFor("organization", { ...base, to: [{ address: "priya@gmail.com", name: "Priya Raman" }] }).options).toEqual([]);
  });

  it("offers the saved booking link as the one link, and nothing without one", () => {
    expect(suggestFor("link", { ...base, bookingLink: "https://cal.example.com/ana" }).options).toEqual(["https://cal.example.com/ana"]);
    expect(suggestFor("link", base).options).toEqual([]);
  });

  it("works out days, months and academic years from today", () => {
    expect(suggestFor("day and time", base).options).toEqual([
      "Thursday, December 10 at 2 PM",
      "Friday, December 11 at 2 PM",
      "Monday, December 14 at 2 PM",
    ]);
    expect(suggestFor("month", base).options).toEqual(["January", "February", "March"]);
    expect(suggestFor("academic year", base).options).toEqual(["2026–27", "2027–28"]);
    expect(suggestFor("academic year", { ...base, now: new Date(2027, 2, 1) }).options).toEqual(["2026–27", "2027–28"]);
  });

  it("asks a descriptive fill-in as written, with nothing to choose", () => {
    expect(suggestFor("one specific thing about their work", base)).toEqual({
      kind: "text",
      question: "One specific thing about their work",
      options: [],
    });
  });
});

describe("helpers", () => {
  it("reads an organisation's name from a domain", () => {
    expect(orgFromDomain("a@riverside.example.org")).toBe("Riverside");
    expect(orgFromDomain("a@mail.harbor-food-bank.org")).toBe("Harbor Food Bank");
    expect(orgFromDomain("a@outlook.com")).toBeUndefined();
    expect(orgFromDomain("a@localhost")).toBeUndefined();
  });

  it("skips weekends", () => {
    const friday = new Date(2026, 11, 11);
    expect(nextWeekdays(friday, 2).map((d) => d.getDate())).toEqual([14, 15]);
  });
});
