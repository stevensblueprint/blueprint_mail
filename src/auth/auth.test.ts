// @vitest-environment happy-dom
import { afterEach, describe, expect, it, vi } from "vitest";
import { readAuthConfig } from "./config";
import { rememberReturnPath, safeReturnPath, takeReturnPath } from "./returnPath";

const COGNITO = {
  VITE_COGNITO_USER_POOL_ID: "us-east-1_AbC123xyz",
  VITE_COGNITO_CLIENT_ID: "4abc0def1ghi2jkl3mno4pqr5s",
  VITE_COGNITO_DOMAIN: "blueprint-mail.auth.us-east-1.amazoncognito.com",
};

const DEV = { dev: true };
const PRODUCTION = { dev: false };

describe("readAuthConfig", () => {
  it("ignores VITE_LOCAL_DEV_USER in a production build and uses Cognito", () => {
    expect(readAuthConfig({ ...COGNITO, VITE_LOCAL_DEV_USER: "alice" }, PRODUCTION)).toEqual({
      mode: "cognito",
      userPoolId: COGNITO.VITE_COGNITO_USER_POOL_ID,
      clientId: COGNITO.VITE_COGNITO_CLIENT_ID,
      domain: COGNITO.VITE_COGNITO_DOMAIN,
    });
  });

  it("is misconfigured, not local, in a production build with only VITE_LOCAL_DEV_USER", () => {
    expect(readAuthConfig({ VITE_LOCAL_DEV_USER: "alice" }, PRODUCTION).mode).toBe("misconfigured");
  });

  it("uses the local dev user and ignores Cognito values when VITE_LOCAL_DEV_USER is set", () => {
    expect(readAuthConfig({ ...COGNITO, VITE_LOCAL_DEV_USER: "alice" }, DEV)).toEqual({ mode: "local", user: "alice" });
  });

  it("builds the Cognito config from the three values", () => {
    expect(readAuthConfig(COGNITO, DEV)).toEqual({
      mode: "cognito",
      userPoolId: "us-east-1_AbC123xyz",
      clientId: "4abc0def1ghi2jkl3mno4pqr5s",
      domain: "blueprint-mail.auth.us-east-1.amazoncognito.com",
    });
  });

  it("names every missing value instead of falling back", () => {
    const c = readAuthConfig({}, DEV);
    expect(c.mode).toBe("misconfigured");
    expect(c.mode === "misconfigured" && c.problems).toHaveLength(3);
  });

  it.each([
    ["https://auth.example.org", "auth.example.org"],
    ["https://auth.example.org/", "auth.example.org"],
    ["auth.example.org/", "auth.example.org"],
  ])("takes the host from the stack's login URL output: %s", (domain, host) => {
    const c = readAuthConfig({ ...COGNITO, VITE_COGNITO_DOMAIN: domain }, DEV);
    expect(c.mode === "cognito" && c.domain).toBe(host);
  });

  it.each([
    ["http://blueprint-mail.auth.us-east-1.amazoncognito.com"],
    ["https://blueprint-mail.auth.us-east-1.amazoncognito.com/login"],
    ["blueprint-mail.auth.us-east-1.amazoncognito.com/login"],
    ["localhost"],
  ])("rejects a domain that is not a bare host: %s", (domain) => {
    const c = readAuthConfig({ ...COGNITO, VITE_COGNITO_DOMAIN: domain }, DEV);
    expect(c).toEqual({ mode: "misconfigured", problems: [expect.stringContaining("VITE_COGNITO_DOMAIN")] });
  });

  it("rejects a malformed pool ID and a local user that is not a plain name", () => {
    expect(readAuthConfig({ ...COGNITO, VITE_COGNITO_USER_POOL_ID: "AbC123" }, DEV).mode).toBe("misconfigured");
    expect(readAuthConfig({ VITE_LOCAL_DEV_USER: "alice:admin" }, DEV).mode).toBe("misconfigured");
    expect(readAuthConfig({ VITE_LOCAL_DEV_USER: " " }, DEV).mode).toBe("misconfigured");
  });
});

describe("return path", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    window.sessionStorage.clear();
  });

  it.each([
    ["/m/hello/c/c-123?view=unread", "/m/hello/c/c-123?view=unread"],
    ["/settings/templates", "/settings/templates"],
    ["https://evil.example.com/", "/"],
    ["//evil.example.com/path", "/"],
    ["/\\evil.example.com", "/"],
    ["/callback?code=abc", "/"],
    ["/logout", "/"],
    ["relative/path", "/"],
    [undefined, "/"],
    [null, "/"],
  ])("keeps only same-origin app paths: %s", (input, expected) => {
    expect(safeReturnPath(input)).toBe(expected);
  });

  it("round-trips once through sessionStorage", () => {
    rememberReturnPath("/m/npo/c/c-9");
    expect(takeReturnPath()).toBe("/m/npo/c/c-9");
    expect(takeReturnPath()).toBe("/");
  });

  it("falls back to the inbox when storage throws", () => {
    rememberReturnPath("/m/hello/c/c-1");
    // Safari with storage blocked throws on the accessor itself.
    vi.spyOn(window, "sessionStorage", "get").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    expect(() => rememberReturnPath("/m/hello")).not.toThrow();
    expect(takeReturnPath()).toBe("/");
  });
});
