import { expect, inbound, tag, test } from "./support";

/*
 * Contract: the app's own API client (src/api/client.ts, loaded by the dev server) against the real
 * local API. Every response must parse into the shape src/api/types.ts promises. The guards are
 * written by hand from types.ts, so a backend change that drops or retypes a field fails here.
 */

type Guard = (v: unknown, at: string) => string[];
const str: Guard = (v, at) => (typeof v === "string" ? [] : [`${at}: expected string, got ${typeof v}`]);
const num: Guard = (v, at) => (typeof v === "number" && Number.isFinite(v) ? [] : [`${at}: expected number`]);
const bool: Guard = (v, at) => (typeof v === "boolean" ? [] : [`${at}: expected boolean`]);
const opt = (g: Guard): Guard => (v, at) => (v === undefined ? [] : g(v, at));
const oneOf = (...values: string[]): Guard => (v, at) => (values.includes(v as string) ? [] : [`${at}: ${String(v)} not in ${values.join("|")}`]);
const arr = (g: Guard): Guard => (v, at) => (Array.isArray(v) ? v.flatMap((x, i) => g(x, `${at}[${i}]`)) : [`${at}: expected array`]);
const obj = (shape: Record<string, Guard>): Guard => (v, at) => {
  if (typeof v !== "object" || v === null) return [`${at}: expected object`];
  return Object.entries(shape).flatMap(([k, g]) => g((v as Record<string, unknown>)[k], `${at}.${k}`));
};

const address = obj({ address: str, name: opt(str) });
const person = obj({ sub: str, name: str });
const status = oneOf("needs_response", "waiting", "resolved");
const flag = oneOf("spam", "auth_failed");
const mailbox = obj({
  id: str,
  provider: oneOf("ses", "gmail", "graph"),
  address: str,
  displayName: str,
  status: oneOf("active", "not_connected", "reconnect_required", "unavailable"),
  statusDetail: opt(str),
  canSend: bool,
});
const profile = obj({ sub: str, name: str, role: opt(str), photoUrl: opt(str), onboardedAt: opt(str) });
const me = obj({ sub: str, email: str, name: str, mailboxes: arr(mailbox), senderOrganization: str, profile });
const teamMember = obj({ sub: str, name: str, role: opt(str), photoUrl: opt(str) });
const stringRecord: Guard = (v, at) =>
  typeof v === "object" && v !== null ? Object.entries(v).flatMap(([k, x]) => str(x, `${at}.${k}`)) : [`${at}: expected object`];
const ticket = obj({ uploadId: str, url: str, fields: stringRecord, maxBytes: num, expiresAt: str });
const yes: Guard = (v, at) => (v === true ? [] : [`${at}: expected true`]);
const summaryShape = {
  mailboxId: str,
  id: str,
  subject: str,
  participants: arr(address),
  snippet: str,
  lastActivityAt: str,
  lastDirection: oneOf("inbound", "outbound"),
  messageCount: num,
  status,
  unread: bool,
  version: num,
  flags: arr(flag),
};
const summary = obj(summaryShape);
const sendStatus = oneOf("pending", "accepted", "delivered", "bounced", "complained", "rejected", "failed", "unknown");
const messageView = obj({
  id: str,
  direction: oneOf("inbound", "outbound"),
  from: address,
  replyTo: arr(address),
  to: arr(address),
  cc: arr(address),
  subject: str,
  date: str,
  text: str,
  html: opt(str),
  remoteContentBlocked: bool,
  attachments: arr(obj({ index: num, filename: str, contentType: str, size: num, inline: bool })),
  flags: arr(flag),
  sentBy: opt(person),
  sendStatus: opt(sendStatus),
});
const audit = obj({
  at: str,
  actor: obj({ sub: str, name: str }),
  action: oneOf("ingested", "replied", "composed", "status_changed", "send_failed", "send_unknown"),
  detail: opt(str),
});
const detail = obj({
  ...summaryShape,
  messages: arr(messageView),
  replyDefaults: obj({ to: arr(address), cc: arr(address), subject: str, from: address }),
  history: arr(audit),
});
const list = obj({ conversations: arr(summary), nextCursor: opt(str) });
const attempt = obj({ requestKey: str, status: sendStatus, mailboxId: str, conversationId: str, createdAt: str, updatedAt: str });
const signature = obj({ id: str, name: str, html: str, isDefault: bool, updatedAt: str });
const template = obj({ id: str, name: str, subject: opt(str), html: str, createdBy: person, updatedBy: person, updatedAt: str, version: num, starter: opt(yes) });
const sesLocation = obj({ mailboxId: str, conversationId: str });

test("the app's API client parses every read and write of the real local API", async ({ page, allowConsole }) => {
  allowConsole(/Failed to load resource: the server responded with a status of 409/);
  const t = tag();
  const sesMessageId = await inbound({ from: "Avery Example <avery@example.com>", subject: `Contract check ${t}`, text: "Shape test." });
  await page.goto("/");
  await expect(page.getByRole("region", { name: "All mailboxes" })).toBeVisible();

  const results = await page.evaluate(
    async ({ run, sesId }) => {
      // The same module instance the app uses (same dev-server URL), so it carries the app's sign-in.
      const clientUrl = "/src/api/client.ts";
      const { api } = (await import(clientUrl)) as typeof import("../src/api/client");
      const out: Record<string, unknown> = {};
      out.me = await api.me();
      out.team = await api.team();
      out.profile = await api.updateProfile({ role: "Events Lead" });
      out.ticket = await api.photoUpload({ contentType: "image/png", size: 100 });
      out.photoDeleted = await api.deletePhoto();
      const all = await api.conversations({ view: "all", limit: 5 });
      out.list = all;
      out.page2 = all.nextCursor ? await api.conversations({ view: "all", limit: 5, cursor: all.nextCursor }) : { conversations: [] };
      out.needs = await api.conversations({ view: "needs_response", mailboxId: "hello", q: "Contract" });
      const loc = await api.sesLocation("hello", sesId);
      out.ses = loc;
      const d = await api.conversation(loc.mailboxId, loc.conversationId);
      out.detail = d;
      out.status = await api.setStatus(d.mailboxId, d.id, { status: "waiting", expectedVersion: d.version });
      const sent = await api.reply(d.mailboxId, d.id, {
        requestKey: crypto.randomUUID(),
        to: d.replyDefaults.to,
        cc: [],
        html: `<p>Contract reply ${run}</p>`,
        expectedLatestMessageId: d.messages.at(-1)?.id,
      });
      out.reply = sent;
      out.attempt = await api.sendAttempt(sent.attempt.requestKey);
      out.compose = await api.compose({ requestKey: crypto.randomUUID(), mailboxId: "hello", to: [{ address: "contract@example.org" }], cc: [], subject: `Contract compose ${run}`, html: "<p>Hi</p>" });
      const sig = await api.createSignature({ name: `Contract ${run}`, html: "<p>Sig</p>", isDefault: false });
      out.signature = sig;
      out.signatureUpdated = await api.updateSignature(sig.id, { name: `Contract ${run} b`, html: "<p>Sig b</p>", isDefault: false });
      out.signatures = await api.signatures();
      out.signatureDeleted = await api.deleteSignature(sig.id);
      const tpl = await api.createTemplate({ name: `Contract ${run}`, subject: "Subject", html: "<p>Template</p>" });
      out.template = tpl;
      const tpl2 = await api.updateTemplate(tpl.id, { name: `Contract ${run} b`, html: "<p>Template b</p>", expectedVersion: tpl.version });
      out.templateUpdated = tpl2;
      out.templates = await api.templates();
      out.templateDeleted = await api.deleteTemplate(tpl.id, tpl2.version);
      // A refused write carries the server's code and, for a version conflict, the current state.
      try {
        // d.version is stale: the status change and the reply above moved it on.
        await api.setStatus(d.mailboxId, d.id, { status: "resolved", expectedVersion: d.version });
        out.conflict = "no error";
      } catch (err) {
        const e = err as { status: number; code: string; message: string; current?: unknown };
        out.conflict = { status: e.status, code: e.code, hasMessage: typeof e.message === "string" && e.message.length > 0, current: e.current };
      }
      return out;
    },
    { run: t, sesId: sesMessageId },
  );

  const problems = [
    ...me(results.me, "me"),
    ...arr(teamMember)(results.team, "team"),
    ...profile(results.profile, "profile"),
    ...ticket(results.ticket, "ticket"),
    ...profile(results.photoDeleted, "photoDeleted"),
    ...list(results.list, "list"),
    ...list(results.page2, "page2"),
    ...list(results.needs, "needs"),
    ...sesLocation(results.ses, "ses"),
    ...detail(results.detail, "detail"),
    ...summary(results.status, "status"),
    ...obj({ attempt, conversation: summary })(results.reply, "reply"),
    ...attempt(results.attempt, "attempt"),
    ...obj({ attempt, conversation: summary })(results.compose, "compose"),
    ...signature(results.signature, "signature"),
    ...signature(results.signatureUpdated, "signatureUpdated"),
    ...arr(signature)(results.signatures, "signatures"),
    ...obj({ deleted: bool })(results.signatureDeleted, "signatureDeleted"),
    ...template(results.template, "template"),
    ...template(results.templateUpdated, "templateUpdated"),
    ...arr(template)(results.templates, "templates"),
    ...obj({ deleted: bool })(results.templateDeleted, "templateDeleted"),
    ...obj({ status: num, code: str, hasMessage: bool, current: summary })(results.conflict, "conflict"),
  ];
  expect(problems).toEqual([]);
  expect((results.team as unknown[]).length).toBeGreaterThan(0);
  expect((results.templates as { starter?: true }[]).some((x) => x.starter)).toBe(true);
  expect((results.conflict as { status: number; code: string }).status).toBe(409);
  expect((results.conflict as { code: string }).code).toBe("conflict");
  expect((results.needs as { conversations: { subject: string }[] }).conversations.map((c) => c.subject)).toContain(`Contract check ${t}`);
});
