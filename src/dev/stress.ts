/*
 * DEV ONLY. Worst-case data and failing APIs for the break-ui stress pass. Loaded by main.tsx only
 * when import.meta.env.DEV is true and the URL has ?stress=<scenario>; production builds drop it.
 *
 *   /?stress=worst     long unbroken names, long subjects, emoji and RTL names, a 300-message
 *                      thread, a huge HTML email with a wide table and images
 *   /?stress=rows1000  1,000 conversations (pages of 30, as the API serves them)
 *   /?stress=one       one mailbox, one conversation, every count at 1
 *   /?stress=empty     signed in with zero mailboxes
 *   /?stress=offline   the API cannot be reached (every request fails to connect)
 *   /?stress=slow      the real local API, 3 s slower
 *   /?stress=401mid    works until a conversation is opened, then every call is 401
 *   /?stress=403       the API answers 403 (signed in, not in the access group)
 *   /?stress=500       the API answers 500 to everything
 *
 * Data enters at the fetch boundary, the same place real data does. All people are fictional
 * (example.org / example.com). The choice is kept in sessionStorage so in-app links keep it.
 */
import type { ConversationDetail, ConversationSummary, Me, MessageView, Signature, TeamMember, Template } from "@/api/types";

export const SCENARIOS = ["worst", "rows1000", "one", "empty", "offline", "slow", "401mid", "403", "500"] as const;
export type Scenario = (typeof SCENARIOS)[number];

const KEY = "bp-mail:dev-stress";

/** The scenario from ?stress=, else the one remembered for this tab. "off" clears it. */
export function scenarioFromUrl(): Scenario | undefined {
  const asked = new URLSearchParams(window.location.search).get("stress");
  try {
    if (asked === "off") window.sessionStorage.removeItem(KEY);
    else if (asked) window.sessionStorage.setItem(KEY, asked);
    const s = asked === "off" ? null : (asked ?? window.sessionStorage.getItem(KEY));
    return SCENARIOS.find((x) => x === s);
  } catch {
    return SCENARIOS.find((x) => x === asked);
  }
}

// ---- worst-case values (plausible, or the backend's real limits) ------------------------------

const NOW = Date.now();
const iso = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();

/** 60 characters, no spaces: a real compound surname, as one token. */
const LONG_NAME = "Wolfeschlegelsteinhausenbergerdorffvoralternwarengewissenhaft".slice(0, 60);
const PEOPLE = [
  { name: LONG_NAME, address: "w.wolfeschlegelsteinhausenbergerdorff@example.org" },
  { name: "Aleksandra Wiśniewska-Kowalczyk", address: "bartholomew.fitzgerald@northwind-industries-holdings.example.com" },
  { name: "Jo", address: "jo@example.com" },
  { name: "ليلى عبد الرحمن الحسيني", address: "layla.alhusseini@example.org" },
  { name: "🦊 Zoë Ångström-Nakamura 🌸", address: "zoe@example.com" },
  { name: "Nguyễn Thị Phượng", address: "phuong.nguyen@example.org" },
  { name: undefined, address: "no-reply+bounce-7f3a9c2e41b04d8f9e6a1c3b5d7f9a1b@notifications.example.com" },
];

const SUBJECTS = [
  "Re: Fwd: Re: [External] Updated proposal for the Harborlight Pantry volunteer scheduling app (v3, includes revised timeline, budget breakdown, and accessibility requirements from the board meeting on 14 November)",
  "Spring sponsorship tiers",
  "Q",
  "طلب تعاون: تطبيق جدولة المتطوعين لبنك الطعام",
  "🎉🎉 You're invited: Blueprint Demo Day 2027 🎉🎉",
  "Fwd: https://drive.example.com/file/d/1aB2cD3eF4gH5iJ6kL7mN8oP9qR0sT1uV2wX3yZ4/view?usp=sharing_eil_se_dm&ts=67a1b2c3",
  "Application: Northfield Arts Collective, Riverside Youth Robotics League and Eastside Community Garden Association (joint submission)",
];

const SNIPPETS = [
  "Hi all, following up on the thread below. The board approved the revised scope on Thursday, but we still need the accessibility audit before we can sign. Can someone from Blueprint confirm the timeline?",
  "",
  "ok",
  "مرحبا، نود أن نتعاون معكم في بناء تطبيق لجدولة المتطوعين.",
  "Please see https://drive.example.com/file/d/1aB2cD3eF4gH5iJ6kL7mN8oP9qR0sT1uV2wX3yZ4/view?usp=sharing_eil_se_dm&ts=67a1b2c3 for the deck",
];

const MAILBOXES: Me["mailboxes"] = [
  { id: "hello", provider: "ses", address: "hello@example.org", displayName: "Blueprint", status: "active", canSend: true },
  {
    id: "partnerships",
    provider: "ses",
    address: "partnerships-and-sponsorship-inquiries@northwind-industries-holdings.example.com",
    displayName: "Blueprint Partnerships and Sponsorship Inquiries Team",
    status: "active",
    canSend: true,
  },
  { id: "npo", provider: "ses", address: "npo@example.org", displayName: "Blueprint", status: "active", canSend: false },
  {
    id: "gmail",
    provider: "gmail",
    address: "blueprint.club.shared.account.2026@example.com",
    displayName: "Blueprint",
    status: "reconnect_required",
    statusDetail: "Google revoked access on 3 December after the account password was changed by another officer. Reconnect from Settings.",
    canSend: false,
  },
];

const ME_NAME = "Alexandria Montgomery-Featherstonehaugh III";
const ME: Me = {
  sub: "local-alice",
  email: "alice@example.edu",
  name: ME_NAME,
  mailboxes: MAILBOXES,
  senderOrganization: "Stevens Blueprint",
  profile: {
    sub: "local-alice",
    name: ME_NAME,
    role: "Vice President of External Partnerships and Nonprofit Outreach",
    onboardedAt: "2026-09-01T12:00:00.000Z",
  },
};

const TEAM: TeamMember[] = [
  { sub: "local-alice", name: ME_NAME, role: ME.profile.role },
  { sub: "local-bob", name: "Bob Ruiz", role: "Treasurer" },
];

function person(i: number) {
  return PEOPLE[i % PEOPLE.length]!;
}

function summaryAt(i: number, total: number): ConversationSummary {
  const p = person(i);
  const mailbox = MAILBOXES[i % 2]!;
  return {
    mailboxId: mailbox.id,
    id: `stress-${i}`,
    subject: SUBJECTS[i % SUBJECTS.length]!,
    participants: i % 3 === 0 ? [p, person(i + 1), person(i + 2)] : [p],
    snippet: SNIPPETS[i % SNIPPETS.length]!,
    lastActivityAt: iso(i * Math.max(1, Math.floor(20_000 / total))),
    lastDirection: i % 4 === 1 ? "outbound" : "inbound",
    messageCount: i === 0 ? 300 : (i % 7) + 1,
    status: (["needs_response", "waiting", "resolved"] as const)[i % 3]!,
    unread: i % 2 === 0,
    version: 1,
    flags: i === 5 ? ["spam", "auth_failed"] : i === 6 ? ["auth_failed"] : [],
  };
}

/** An inline image of a given size (remote images are stripped, so newsletters arrive like this). */
function img(w: number, h: number): string {
  const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${w}" height="${h}"><rect width="100%" height="100%" fill="silver"/></svg>`;
  return `<img alt="Chart" width="${w}" height="${h}" src="data:image/svg+xml;base64,${btoa(svg)}">`;
}

/** A real-shaped newsletter: fixed-width layout table, a wide data table, images, a long link. */
const HUGE_HTML = (() => {
  const cols = Array.from({ length: 14 }, (_, i) => `<th>Quarter ${i + 1} volunteer hours</th>`).join("");
  const rows = Array.from({ length: 40 }, (_, r) => `<tr>${Array.from({ length: 14 }, (__, c) => `<td>${(r * 37 + c * 11) % 997}</td>`).join("")}</tr>`).join("");
  return `<table width="1400" style="width:1400px" cellpadding="0" cellspacing="0"><tr><td>
    <h1>Northwind Community Impact Report, Fall 2026</h1>
    ${img(2400, 600)}
    <p>Full report: https://reports.example.org/impact/2026/fall/northwind-community-impact-report-final-v12-approved-by-board-2026-11-30.pdf</p>
    <table border="1"><thead><tr>${cols}</tr></thead><tbody>${rows}</tbody></table>
    ${Array.from({ length: 30 }, (_, i) => `<p>Section ${i + 1}. ${SNIPPETS[0]}</p>`).join("")}
    ${img(1200, 900)}
  </td></tr></table>`;
})();

function messageAt(c: ConversationSummary, i: number, count: number): MessageView {
  const inbound = (count - 1 - i) % 2 === 0; // The newest is inbound: the huge HTML email.
  const p = c.participants[0]!;
  const last = i === count - 1;
  // Stress text has no quoted history, so its preview is the text itself, as the mail service would make it.
  const text = last ? "See the report below." : i % 9 === 0 ? SNIPPETS[4]! : `${SNIPPETS[i % 4] || "(no text)"} (message ${i + 1})`;
  const flat = text.replace(/\s+/g, " ").trim();
  return {
    id: `${c.id}-m${String(i).padStart(4, "0")}`,
    direction: inbound ? "inbound" : "outbound",
    from: inbound ? p : { address: "hello@example.org", name: "Blueprint" },
    replyTo: [],
    to: inbound ? [{ address: "hello@example.org" }] : [p],
    cc: i % 5 === 0 ? PEOPLE.slice(0, 5) : [],
    subject: c.subject,
    date: iso((count - i) * 7),
    snippet: flat.length > 200 ? `${flat.slice(0, 199)}…` : flat,
    text,
    ...(last && inbound ? { html: HUGE_HTML, remoteContentBlocked: true } : { remoteContentBlocked: false }),
    attachments:
      i === 1
        ? [
            { index: 0, filename: "Northwind-Community-Impact-Report-Fall-2026-final-v12-approved-by-board.pdf", contentType: "application/pdf", size: 18_874_368, inline: false },
            { index: 1, filename: "a.png", contentType: "image/png", size: 312, inline: false },
          ]
        : [],
    flags: [],
    ...(inbound ? {} : { sentBy: { sub: "local-alice", name: ME.name }, sendStatus: i === 3 ? "bounced" : "delivered" }),
  } as MessageView;
}

function detailOf(c: ConversationSummary): ConversationDetail {
  const count = c.messageCount;
  const messages = Array.from({ length: count }, (_, i) => messageAt(c, i, count));
  return {
    ...c,
    messages,
    replyDefaults: { to: c.participants.slice(0, 1), cc: c.participants.slice(1), subject: `Re: ${c.subject}`, from: { address: "hello@example.org" } },
    history: Array.from({ length: Math.min(40, count) }, (_, i) => ({
      at: iso((count - i) * 7),
      actor: i % 3 === 0 ? { sub: "system", name: "Blueprint Mail" } : { sub: "local-alice", name: ME.name },
      action: (["ingested", "replied", "status_changed"] as const)[i % 3]!,
      ...(i % 3 === 2 ? { detail: "needs_response → waiting" } : {}),
    })),
  };
}

const SIGNATURES: Signature[] = [
  { id: "s1", name: `${LONG_NAME} (E-Board, Partnerships)`, html: `<p>${LONG_NAME}<br>Vice President, Partnerships and Sponsorship</p>`, isDefault: true, updatedAt: iso(60) },
];
const TEMPLATES: Template[] = [
  {
    id: "t1",
    name: SUBJECTS[0]!,
    subject: SUBJECTS[0]!,
    html: `<p>${SNIPPETS[0]}</p>`,
    createdBy: { sub: "local-alice", name: ME.name },
    updatedBy: { sub: "local-alice", name: ME.name },
    updatedAt: iso(90),
    version: 1,
  },
];

// ---- the fake API ---------------------------------------------------------------------------

function json(status: number, body: unknown): Response {
  return new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });
}

const ERROR_TEXT: Record<number, [string, string]> = {
  401: ["unauthenticated", "Sign in again."],
  403: ["forbidden", "You are not in the Blueprint Mail access group."],
  500: ["internal", "Something went wrong."],
};

function fail(status: number): Response {
  const [code, message] = ERROR_TEXT[status] ?? ["internal", "Something went wrong."];
  return json(status, { error: { code, message } });
}

function dataApi(scenario: "worst" | "rows1000" | "one" | "empty") {
  const total = scenario === "rows1000" ? 1000 : scenario === "one" ? 1 : scenario === "empty" ? 0 : 60;
  const me: Me = scenario === "empty" ? { ...ME, mailboxes: [] } : scenario === "one" ? { ...ME, mailboxes: MAILBOXES.slice(0, 1) } : ME;
  const all = Array.from({ length: total }, (_, i) =>
    scenario === "one" ? { ...summaryAt(0, 1), messageCount: 1, participants: [person(2)] } : summaryAt(i, total),
  );
  const details = new Map<string, ConversationDetail>();
  const detail = (id: string) => {
    const c = all.find((x) => x.id === id);
    if (!c) return undefined;
    if (!details.has(id)) details.set(id, detailOf(c));
    return details.get(id)!;
  };

  return async (method: string, url: URL, body: unknown): Promise<Response> => {
    const p = url.pathname.replace(/^\/api/, "");
    if (p === "/me") return json(200, me);
    if (p === "/conversations") {
      const view = url.searchParams.get("view") ?? "all";
      const box = url.searchParams.get("mailboxId");
      const q = (url.searchParams.get("q") ?? "").toLowerCase();
      const limit = Number(url.searchParams.get("limit") ?? 30);
      const from = Number(url.searchParams.get("cursor") ?? 0);
      const rows = all.filter(
        (c) =>
          (!box || c.mailboxId === box) &&
          (view === "all" ||
            (view === "unread" && c.unread) ||
            (view === "needs_response" && c.status === "needs_response") ||
            (view === "resolved" && c.status === "resolved") ||
            (view === "sent" && c.lastDirection === "outbound")) &&
          (!q || c.subject.toLowerCase().includes(q)),
      );
      const page = rows.slice(from, from + limit);
      return json(200, { conversations: page, ...(from + limit < rows.length ? { nextCursor: String(from + limit) } : {}) });
    }
    const conv = /^\/mailboxes\/[^/]+\/conversations\/([^/]+)(\/status|\/reply)?$/.exec(p);
    if (conv) {
      const d = detail(decodeURIComponent(conv[1]!));
      if (!d) return json(404, { error: { code: "not_found", message: "Not found" } });
      if (method === "POST" && conv[2] === "/status") {
        const status = (body as { status: ConversationSummary["status"] }).status;
        Object.assign(d, { status, version: d.version + 1 });
        const s = all.find((x) => x.id === d.id)!;
        Object.assign(s, { status, version: d.version });
        return json(200, s);
      }
      if (method === "POST" && conv[2] === "/reply") return json(422, { error: { code: "invalid", message: "Sending is turned off in the stress data." } });
      if (d.unread) {
        d.unread = false;
        all.find((x) => x.id === d.id)!.unread = false;
      }
      return json(200, d);
    }
    if (p === "/signatures") return json(200, SIGNATURES);
    if (p === "/templates") return json(200, TEMPLATES);
    if (p === "/team") return json(200, TEAM);
    return json(404, { error: { code: "not_found", message: "Not in the stress data." } });
  };
}

/** Wraps window.fetch so /api requests get the scenario's answers. */
export function install(scenario: Scenario): void {
  const real = window.fetch.bind(window);
  const data = scenario === "worst" || scenario === "rows1000" || scenario === "one" || scenario === "empty" ? dataApi(scenario) : undefined;
  let opened = false;
  window.fetch = async (input, init) => {
    const url = new URL(typeof input === "string" ? input : input instanceof URL ? input.href : input.url, window.location.href);
    if (!url.pathname.startsWith("/api/")) return real(input, init);
    const method = (init?.method ?? "GET").toUpperCase();
    switch (scenario) {
      case "offline":
        throw new TypeError("Failed to fetch");
      case "slow":
        await new Promise((r) => setTimeout(r, 3_000));
        return real(input, init);
      case "401mid":
        if (/\/conversations\/[^/]+$/.test(url.pathname)) opened = true;
        return opened ? fail(401) : real(input, init);
      case "403":
        return fail(403);
      case "500":
        return fail(500);
      default: {
        const body = typeof init?.body === "string" ? (JSON.parse(init.body) as unknown) : undefined;
        return data!(method, url, body);
      }
    }
  };
  mountSwitcher(scenario);
}

/** The dev-only toggle, fixed bottom-center: plain chrome, not part of the design under test. */
function mountSwitcher(active: Scenario): void {
  const bar = document.createElement("nav");
  bar.setAttribute("aria-label", "Stress data (dev only)");
  bar.style.cssText =
    "position:fixed;left:50%;bottom:8px;transform:translateX(-50%);z-index:2147483647;display:flex;gap:2px;padding:2px;border-radius:8px;background:ButtonFace;font:12px system-ui,sans-serif;max-width:calc(100vw - 16px);overflow-x:auto";
  for (const s of ["off", ...SCENARIOS]) {
    const a = document.createElement("a");
    a.textContent = s;
    a.href = `/?stress=${s}`;
    a.style.cssText = `padding:4px 8px;border-radius:6px;color:ButtonText;text-decoration:none;white-space:nowrap;${s === active ? "background:Canvas" : ""}`;
    bar.append(a);
  }
  document.body.append(bar);
}
