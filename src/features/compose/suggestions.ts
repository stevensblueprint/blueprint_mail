import type { Address } from "@/api/types";
import type { FillInKind, FillInSpec } from "@/features/editor/FillInChip";
import { isOrganisation } from "@/lib/format";
import { theirFirstName } from "./fillins";

export type { FillInKind, FillInSpec };

/** What the composer knows that can answer a fill-in. */
export interface SuggestionSources {
  to: Address[];
  cc: Address[];
  /** Everyone in the conversation so far (a reply), for an organisation's name. */
  participants: Address[];
  bookingLink?: string;
  now: Date;
}

const MAX_OPTIONS = 4;

export function fillInKind(prompt: string): FillInKind {
  const p = prompt.trim().toLowerCase();
  if (p === "their name" || p === "their first name") return "name";
  if (p === "organization" || p === "organisation" || p === "company" || p === "their organization" || p === "their company") return "organization";
  if (p === "link" || p === "booking link") return "link";
  if (p === "day and time" || p === "date and time") return "dayTime";
  if (p === "date" || p === "day") return "date";
  if (p === "month") return "month";
  if (p === "academic year") return "academicYear";
  return "text";
}

const QUESTION: Record<Exclude<FillInKind, "text">, string> = {
  name: "Their first name?",
  organization: "Which organization?",
  link: "Your booking link?",
  dayTime: "Which day and time?",
  date: "Which day?",
  month: "Which month?",
  academicYear: "Which academic year?",
};

/** The question and suggestions for one fill-in, from data the composer really has. */
export function suggestFor(prompt: string, sources: SuggestionSources): FillInSpec {
  const kind = fillInKind(prompt);
  if (kind === "text") return { kind, question: sentence(prompt), options: [] };
  const question = kind === "organization" && /company/i.test(prompt) ? "Which company?" : QUESTION[kind];
  return { kind, question, options: optionsFor(kind, sources).slice(0, MAX_OPTIONS) };
}

function optionsFor(kind: FillInKind, s: SuggestionSources): string[] {
  switch (kind) {
    case "name":
      return unique([...s.to, ...s.cc].map(theirFirstName));
    case "organization":
      return organisations(s);
    case "link":
      return s.bookingLink ? [s.bookingLink] : [];
    case "dayTime":
      return nextWeekdays(s.now, 3).map((d) => `${DAY.format(d)} at 2 PM`);
    case "date":
      return nextWeekdays(s.now, 3).map((d) => DAY.format(d));
    case "month":
      return [1, 2, 3].map((n) => MONTH.format(new Date(s.now.getFullYear(), s.now.getMonth() + n, 1)));
    case "academicYear": {
      const first = academicYearStart(s.now);
      return [academicYear(first), academicYear(first + 1)];
    }
    default:
      return [];
  }
}

/**
 * Organisations the recipients belong to: a conversation participant at the same domain whose
 * display name reads as an organisation ("Harbor Food Bank"), then the domain itself made readable
 * ("riverside.example.org" is "Riverside"). Personal mail services give nothing.
 */
function organisations(s: SuggestionSources): string[] {
  const recipients = [...s.to, ...s.cc];
  const domains = new Set(recipients.map((a) => domainOf(a.address)).filter(Boolean));
  const named = [...s.participants, ...recipients]
    .filter((a) => domains.has(domainOf(a.address)) && a.name?.trim() && (isOrganisation(a) || theirFirstName(a) === undefined))
    .map((a) => a.name?.trim());
  return unique([...named, ...recipients.map((a) => orgFromDomain(a.address))]);
}

/** Mail services people use for themselves: their domain says nothing about an organisation. */
const PERSONAL_MAIL = new Set([
  "gmail", "googlemail", "yahoo", "outlook", "hotmail", "live", "msn", "icloud", "me", "mac", "aol", "proton", "protonmail", "pm", "gmx", "zoho", "yandex", "fastmail", "hey",
]);
/** Labels that never name the organisation: subdomains for mail and the web, and reserved example domains. */
const GENERIC_LABELS = new Set(["mail", "email", "www", "web", "info", "mx", "smtp", "example", "co", "com", "org", "net", "edu", "ac", "gov"]);

function domainOf(address: string): string {
  return address.split("@")[1]?.trim().toLowerCase() ?? "";
}

/** "riverside.example.org" is "Riverside"; "harbor-food-bank.org" is "Harbor Food Bank". */
export function orgFromDomain(address: string): string | undefined {
  const labels = domainOf(address).split(".").filter(Boolean);
  if (labels.length < 2) return undefined;
  const meaningful = labels.slice(0, -1).filter((l) => !GENERIC_LABELS.has(l));
  const label = meaningful.at(-1);
  if (!label || PERSONAL_MAIL.has(label) || /^\d+$/.test(label)) return undefined;
  return label
    .split(/[-_]+/)
    .filter(Boolean)
    .map((w) => w[0]!.toUpperCase() + w.slice(1))
    .join(" ");
}

const DAY = new Intl.DateTimeFormat("en-US", { weekday: "long", month: "long", day: "numeric" });
const MONTH = new Intl.DateTimeFormat("en-US", { month: "long" });

/** The next `count` weekdays after today, in the viewer's time zone. */
export function nextWeekdays(now: Date, count: number): Date[] {
  const days: Date[] = [];
  const d = new Date(now.getFullYear(), now.getMonth(), now.getDate());
  while (days.length < count) {
    d.setDate(d.getDate() + 1);
    if (d.getDay() !== 0 && d.getDay() !== 6) days.push(new Date(d));
  }
  return days;
}

/** The academic year runs from August to July: in December 2026 it began in 2026. */
function academicYearStart(now: Date): number {
  return now.getMonth() >= 7 ? now.getFullYear() : now.getFullYear() - 1;
}

/** "2026–27": an en dash with no spaces, as voice.md writes ranges. */
function academicYear(start: number): string {
  return `${start}–${String((start + 1) % 100).padStart(2, "0")}`;
}

function sentence(text: string): string {
  const t = text.trim();
  return t ? t[0]!.toUpperCase() + t.slice(1) : t;
}

function unique(values: (string | undefined)[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    const key = v?.toLowerCase();
    if (!v || !key || seen.has(key)) continue;
    seen.add(key);
    out.push(v);
  }
  return out;
}
