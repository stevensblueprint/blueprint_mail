import { describe, expect, it } from "vitest";
import { documentTitle } from "./title";

describe("documentTitle", () => {
  it("names the page, then the app", () => {
    expect(documentTitle("Settings")).toBe("Settings · Blueprint Mail");
  });

  it("is just the app name without a page", () => {
    expect(documentTitle()).toBe("Blueprint Mail");
  });

  it("puts the Needs response count first when there is one", () => {
    expect(documentTitle("Needs response", 3)).toBe("(3) Needs response · Blueprint Mail");
    expect(documentTitle("Re: Tutor matching", 1)).toBe("(1) Re: Tutor matching · Blueprint Mail");
  });

  it("marks the count N+ when the counts stopped short", () => {
    expect(documentTitle("Needs response", 55, true)).toBe("(55+) Needs response · Blueprint Mail");
  });

  it("adds no count at zero", () => {
    expect(documentTitle("All mailboxes", 0)).toBe("All mailboxes · Blueprint Mail");
  });
});
