// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { frameDocument, prepareHtml, prepareText } from "./body";

/** Text of a prepared fragment, one space between text nodes, whitespace collapsed. */
function text(html: string | undefined): string {
  const doc = new DOMParser().parseFromString(html ?? "", "text/html");
  const walker = doc.createTreeWalker(doc.body, NodeFilter.SHOW_TEXT);
  const parts: string[] = [];
  for (let n = walker.nextNode(); n; n = walker.nextNode()) parts.push(n.textContent ?? "");
  return parts.join(" ").replace(/\s+/g, " ").trim();
}

// Bodies as the mail service stores them: sanitized, classes dropped, quoted history marked.
const GMAIL =
  '<div dir="ltr"><div>Thursday at 4 works for us.</div><div><br /></div><div>Tomás</div></div><br />' +
  '<div data-quoted="true"><div dir="ltr">On Mon, Dec 7, 2026 at 3:12 PM Stevens Blueprint &lt;hello@sitblueprint.com&gt; wrote:<br /></div>' +
  '<blockquote data-quoted="true"><div>Hi Tomás,</div><div data-quoted="true"><blockquote data-quoted="true">Hello Blueprint team,</blockquote></div></blockquote></div>';

const OUTLOOK =
  "<div>Friday morning is better for our board.</div><div><br /></div><div>Nadia Okafor</div>" +
  '<div></div><hr /><div dir="ltr" data-quoted="rest"><font><b>From:</b> Stevens Blueprint<br /><b>Sent:</b> Monday</font><div> </div></div>' +
  "<div><p>Hi Nadia,</p><p>Thanks for walking us through the stock counts.</p></div>";

const FORWARD_BLOCK = (from: string, body: string) =>
  `<div data-quoted="true"><div dir="ltr">---------- Forwarded message ---------<br />From: <strong>${from}</strong><br />Subject: Microgrants<br /></div><br /><br />${body}</div>`;

describe("quoted history in HTML mail", () => {
  it("folds a Gmail quote, with every earlier level inside it, and keeps the new text", () => {
    const out = prepareHtml(GMAIL);
    expect(text(out.main)).toBe("Thursday at 4 works for us. Tomás");
    expect(text(out.quoted)).toBe("On Mon, Dec 7, 2026 at 3:12 PM Stevens Blueprint <hello@sitblueprint.com> wrote: Hi Tomás, Hello Blueprint team,");
  });

  it("folds Outlook history from its From/Sent block to the end, with the rule above it", () => {
    const out = prepareHtml(OUTLOOK);
    expect(text(out.main)).toBe("Friday morning is better for our board. Nadia Okafor");
    expect(out.main).not.toContain("<hr");
    expect(text(out.quoted)).toBe("From: Stevens Blueprint Sent: Monday Hi Nadia, Thanks for walking us through the stock counts.");
  });

  it("folds Outlook history that continues after the element holding its header", () => {
    const out = prepareHtml('<div><div>New text</div><div data-quoted="rest">From: A</div></div><div>older message</div>');
    expect(text(out.main)).toBe("New text");
    expect(text(out.quoted)).toBe("From: A older message");
  });

  it("shows a forwarded message in place instead of folding it", () => {
    const html = `<div dir="ltr">Sharing in case the nonprofit team wants to apply.<br /><br />${FORWARD_BLOCK("Grants Desk", "<div>The fund is opening a round of microgrants.</div>")}</div>`;
    const out = prepareHtml(html);
    expect(out.quoted).toBeUndefined();
    expect(text(out.main)).toContain("Sharing in case the nonprofit team wants to apply. ---------- Forwarded message");
    expect(text(out.main)).toContain("The fund is opening a round of microgrants.");
  });

  it("shows a nested forward whole, including a reply quoted inside it", () => {
    const inner = FORWARD_BLOCK("Program Office", '<div>The fellowship pairs graduate students with organizations.</div><div data-quoted="true">On Fri, B wrote: earlier note</div>');
    const out = prepareHtml(`<div dir="ltr"><br />${FORWARD_BLOCK("Outreach Team", `<div>Please pass this on.<br /><br />${inner}</div>`)}</div>`);
    expect(out.quoted).toBeUndefined();
    expect(text(out.main).match(/Forwarded message/g)).toHaveLength(2);
    expect(text(out.main)).toContain("The fellowship pairs graduate students");
    expect(text(out.main)).toContain("earlier note");
  });

  it("never folds a message down to nothing", () => {
    const html = '<div data-quoted="true">On Mon, A wrote:<blockquote data-quoted="true">the only content</blockquote></div>';
    const out = prepareHtml(html);
    expect(out.quoted).toBeUndefined();
    expect(text(out.main)).toBe("On Mon, A wrote: the only content");
  });

  it("highlights search hits in the folded part too", () => {
    const out = prepareHtml(OUTLOOK, "stock");
    expect(out.quoted).toContain("<mark");
    expect(out.main).not.toContain("<mark");
  });
});

describe("quoted history in plain-text mail", () => {
  it("folds a one-line attribution and the > lines under it", () => {
    const out = prepareText("That makes sense.\n\nSam\n\nOn Tue, Dec 8, 2026, Stevens Blueprint <hello@sitblueprint.com> wrote:\n> Hi Sam,\n>\n> Applications closed.\n");
    expect(out.main).toBe("That makes sense.\n\nSam");
    expect(out.quoted).toMatch(/^On Tue, Dec 8, 2026, Stevens Blueprint <hello@sitblueprint.com> wrote:\n> Hi Sam,/);
  });

  it("folds Gmail's wrapped attribution, separated from the quote by a blank line", () => {
    const out = prepareText("Thursday works.\n\nTomás\n\nOn Mon, Dec 7, 2026 at 3:12 PM Stevens Blueprint <hello@sitblueprint.com>\nwrote:\n\n> Hi Tomás,\n>\n>> Hello Blueprint team,\n");
    expect(out.main).toBe("Thursday works.\n\nTomás");
    expect(out.quoted).toMatch(/^On Mon, Dec 7, 2026 at 3:12 PM Stevens Blueprint <hello@sitblueprint.com>\nwrote:\n\n> Hi Tomás,/);
  });

  it("folds a short “Name wrote:” attribution too", () => {
    expect(prepareText("Sounds good.\n\nPat Lee wrote:\n> Room 204?\n")).toEqual({ main: "Sounds good.", quoted: "Pat Lee wrote:\n> Room 204?\n" });
  });

  it("leaves answers written between quoted lines as they are", () => {
    const inline = "> Can you do Friday?\nYes, after 2.\n> And the room?\nRoom 204.";
    expect(prepareText(inline)).toEqual({ main: inline });
  });
});

describe("reply attributions in other languages", () => {
  const quote = "\n> Hola Lucía:\n>\n> ¿Les viene bien el jueves?\n";
  it.each([
    ["Spanish", "El lun, 7 dic 2026 a las 15:12, Stevens Blueprint (<hello@sitblueprint.com>) escribió:"],
    ["Spanish, wrapped by Gmail", "El lun, 7 dic 2026 a las 15:12, Stevens Blueprint (<hello@sitblueprint.com>)\nescribió:\n"],
    ["French, with a no-break space", "Le lun. 7 déc. 2026 à 15:12, Stevens Blueprint <hello@sitblueprint.com> a écrit\u00a0:"],
    ["French, with a plain space", "Le 7 déc. 2026 à 15:12, Stevens Blueprint <hello@sitblueprint.com> a écrit :"],
    ["German", "Am Mo., 7. Dez. 2026 um 15:12 Uhr schrieb Stevens Blueprint <hello@sitblueprint.com>:"],
    ["German, wrapped after the address", "Am Mo., 7. Dez. 2026 um 15:12 Uhr schrieb Stevens Blueprint <\nhello@sitblueprint.com>:"],
    ["Portuguese", "Em seg., 7 de dez. de 2026 às 15:12, Stevens Blueprint <hello@sitblueprint.com> escreveu:"],
    ["Italian", "Il giorno lun 7 dic 2026 alle ore 15:12 Stevens Blueprint <hello@sitblueprint.com> ha scritto:"],
  ])("folds a %s attribution and the > lines under it", (_label, attribution) => {
    const out = prepareText(`Perfecto, nos vemos el jueves.\n\nLucía\n\n${attribution}${quote}`);
    expect(out.main).toBe("Perfecto, nos vemos el jueves.\n\nLucía");
    expect(out.quoted).toBe(`${attribution}${quote}`);
  });

  it("leaves a sentence that only uses the word above a quote in the message", () => {
    for (const line of ["El equipo escribió:", "Lucía escribió:", "El presidente escribió la carta el 7 dic 2026:", "Le comité a écrit :", "Am Montag schrieb sie:"]) {
      expect(prepareText(`Perfecto.\n\n${line}\n> Hola Lucía:\n`)).toEqual({ main: `Perfecto.\n\n${line}`, quoted: "> Hola Lucía:\n" });
    }
  });
});

const csp = (doc: string) => /content="([^"]*)"/.exec(doc.slice(doc.indexOf("Content-Security-Policy")))![1]!;

describe("frameDocument", () => {

  it("allows data: images only, or also the app's own /brand/ folder when given its origin", () => {
    expect(csp(frameDocument("<p>Hi</p>"))).toContain("img-src data:;");
    expect(csp(frameDocument("<p>Hi</p>", "https://mail.example.org"))).toContain("img-src data: https://mail.example.org/brand/;");
    expect(csp(frameDocument("<p>Hi</p>", "https://mail.example.org"))).toContain("default-src 'none'");
  });
});

