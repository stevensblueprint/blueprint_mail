import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { test as base, expect, type Page } from "@playwright/test";

/** The local mail API started by playwright.config.ts (fresh in-memory data each run). */
export const API_URL = process.env.E2E_API_URL ?? "http://127.0.0.1:8795";
const DATA_DIR = process.env.E2E_DATA_DIR ?? "";

export type User = "alice" | "bob" | "dana" | "erin";

/** Calls the local API as a dev user. Returns status and parsed body; never logs bodies. */
export async function callApi<T = unknown>(user: User, method: string, apiPath: string, body?: unknown): Promise<{ status: number; body: T }> {
  const res = await fetch(`${API_URL}/api${apiPath}`, {
    method,
    headers: { authorization: `Bearer local-dev:${user}`, ...(body === undefined ? {} : { "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  const text = await res.text();
  return { status: res.status, body: (text ? JSON.parse(text) : undefined) as T };
}

/** A short unique tag so each test finds its own mail among the seed and earlier runs. */
export function tag(): string {
  return `${Date.now().toString(36)}${Math.floor(Math.random() * 1e4).toString(36)}`;
}

/** Delivers a fictional inbound email to an SES mailbox, as if from outside. */
export async function inbound(opts: { mailboxId?: string; from: string; subject: string; text: string }): Promise<string> {
  const { status, body } = await callApi<{ sesMessageId: string }>("alice", "POST", "/local-dev/inbound", {
    mailboxId: opts.mailboxId ?? "hello",
    from: opts.from,
    subject: opts.subject,
    text: opts.text,
  });
  expect(status, "local inbound accepted").toBe(200);
  return body.sesMessageId;
}

/** Raw MIME the local API wrote instead of sending, newest first. */
export function outbox(): string[] {
  if (!DATA_DIR) return [];
  const dir = path.join(DATA_DIR, "outbox");
  try {
    return readdirSync(dir)
      .filter((f) => f.endsWith(".eml"))
      .map((f) => readFileSync(path.join(dir, f), "utf8"));
  } catch {
    return [];
  }
}

/** Waits for a list row with this subject and opens it. */
export async function openConversation(page: Page, subject: string): Promise<void> {
  const row = page.getByRole("button", { name: new RegExp(escape(subject)) }).first();
  await expect(row).toBeVisible();
  await row.click();
  await expect(thread(page).getByRole("heading", { name: subject })).toBeVisible();
}

/** The open conversation. */
export function thread(page: Page) {
  return page.getByRole("main", { name: "Conversation" });
}

export function escape(s: string): string {
  return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

type Fixtures = {
  /** Console errors and page errors a test expects (e.g. the 409 a conflict test causes). */
  allowConsole: (pattern: RegExp) => void;
};

/**
 * Makes the app act as another seeded user: its API calls carry that user's local token. The app
 * itself always starts as alice (playwright.config.ts), so this is how a test meets a fresh profile.
 */
export async function actAs(page: Page, user: User): Promise<void> {
  await page.route("**/api/**", (route) =>
    route.continue({ headers: { ...route.request().headers(), authorization: `Bearer local-dev:${user}` } }),
  );
}

/**
 * Every test fails if the page logs a console error or warning, throws, or reports a window error
 * (such as "ResizeObserver loop completed"), unless the test allowed that message first.
 *
 * Before any test, alice has finished the first sign-in card (with a role), so it stays out of the
 * flows that aren't about it. 07-profile.spec.ts meets the card as bob and dana.
 */
export const test = base.extend<Fixtures & { consoleGuard: RegExp[] }, { aliceOnboarded: void }>({
  aliceOnboarded: [
    // oxlint-disable-next-line no-empty-pattern -- Playwright fixtures destructure their dependencies, and this one has none
    async ({}, provide) => {
      expect((await callApi("alice", "GET", "/me")).status).toBe(200);
      expect((await callApi("alice", "PUT", "/me/profile", { role: "Events Lead", onboarded: true })).status).toBe(200);
      await provide();
    },
    { scope: "worker", auto: true },
  ],
  // Runs for every test. Its value is the list of allowed messages, which allowConsole adds to.
  consoleGuard: [
    async ({ page }, provide) => {
      // Playwright injects the init script below into every frame. In the email frame (sandboxed,
      // no allow-scripts) Chrome blocks it and says so: that line is the sandbox working.
      const allowed = [/^Blocked script execution in 'about:srcdoc' because the document's frame is sandboxed/];
      const problems: string[] = [];
      const note = (kind: string, text: string) => {
        if (!allowed.some((p) => p.test(text))) problems.push(`${kind}: ${text.slice(0, 300)}`);
      };
      page.on("console", (m) => {
        if (m.type() === "error" || m.type() === "warning") note(`console.${m.type()}`, m.text());
        else if (m.text().startsWith("[window error]")) note("window error", m.text());
      });
      page.on("pageerror", (e) => note("pageerror", e.message));
      await page.addInitScript(() => {
        if (window.top !== window) return;
        window.addEventListener("error", (e) => console.log(`[window error] ${e.message}`));
      });
      await provide(allowed);
      expect(problems, "console and page errors").toEqual([]);
    },
    { auto: true },
  ],
  allowConsole: async ({ consoleGuard }, provide) => provide((p) => void consoleGuard.push(p)),
});

export { expect };
