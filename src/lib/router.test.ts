import { describe, expect, it } from "vitest";
import { parseRoute } from "./router";

describe("parseRoute: Discord Open email links", () => {
  it("accepts mixed-case SES message ids (SES ids are not lower case)", () => {
    expect(parseRoute("/m/hello/ses/0100018F3A2bC4dE-5f6A7b8C-9d0E-1F2a-3B4c-5D6e7F8a9B0c-000000")).toEqual({
      name: "ses",
      mailboxId: "hello",
      sesMessageId: "0100018F3A2bC4dE-5f6A7b8C-9d0E-1F2a-3B4c-5D6e7F8a9B0c-000000",
    });
  });

  it("still accepts the lower-case ids the local API makes", () => {
    expect(parseRoute("/m/npo/ses/3f2a9c0d1e4b5a6c7d8e")).toMatchObject({ name: "ses", sesMessageId: "3f2a9c0d1e4b5a6c7d8e" });
  });

  it("rejects characters outside letters, digits and hyphens, matching the API route", () => {
    expect(parseRoute("/m/hello/ses/abc_def").name).toBe("not_found");
    expect(parseRoute("/m/hello/ses/abc.def").name).toBe("not_found");
    expect(parseRoute("/m/hello/ses/abc%2Fdef").name).toBe("not_found");
  });

  it("rejects ids longer than 100 characters", () => {
    expect(parseRoute(`/m/hello/ses/${"A".repeat(100)}`).name).toBe("ses");
    expect(parseRoute(`/m/hello/ses/${"A".repeat(101)}`).name).toBe("not_found");
  });
});

describe("parseRoute: other routes", () => {
  it("maps conversations, mailboxes and settings", () => {
    expect(parseRoute("/")).toEqual({ name: "inbox" });
    expect(parseRoute("/m/hello/")).toEqual({ name: "inbox", mailboxId: "hello" });
    expect(parseRoute("/m/hello/c/01JABC")).toEqual({ name: "inbox", mailboxId: "hello", conversationId: "01JABC" });
    expect(parseRoute("/settings/templates")).toEqual({ name: "settings", section: "templates" });
    expect(parseRoute("/design")).toEqual({ name: "design" });
    expect(parseRoute("/nope/x")).toEqual({ name: "not_found" });
  });
});
