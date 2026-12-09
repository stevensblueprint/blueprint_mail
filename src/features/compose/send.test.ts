import { describe, expect, it } from "vitest";
import { message } from "@/test/fixtures";
import { conflictHeadline } from "./send";

const API = "Bob Example replied after you opened this conversation. Nothing was sent.";

describe("conflictHeadline", () => {
  it("names the member who replied", () => {
    const theirs = message({ direction: "outbound", sentBy: { sub: "bob", name: "Bob Example" }, from: { address: "hello@example.org" } });
    expect(conflictHeadline([theirs], API)).toBe("Bob Example replied while you were writing.");
  });

  it("names the sender when the new message came in from outside", () => {
    const theirs = message({ direction: "inbound", from: { address: "rosa@example.org", name: "Rosa Delgado" } });
    expect(conflictHeadline([theirs], API)).toBe("Rosa Delgado sent a new message while you were writing.");
  });

  it("uses the newest of several", () => {
    const first = message({ id: "m2", direction: "inbound", from: { address: "rosa@example.org", name: "Rosa Delgado" } });
    const last = message({ id: "m3", direction: "outbound", sentBy: { sub: "bob", name: "Bob Example" }, from: { address: "hello@example.org" } });
    expect(conflictHeadline([first, last], API)).toBe("Bob Example replied while you were writing.");
  });

  it("falls back to the API's sentence, without the Nothing was sent that follows it", () => {
    expect(conflictHeadline([], API)).toBe("Bob Example replied after you opened this conversation.");
    expect(conflictHeadline([], "Nothing was sent.")).toBe("Someone else wrote in this conversation.");
  });
});
