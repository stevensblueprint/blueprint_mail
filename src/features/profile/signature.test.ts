// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanSignatureHtml, previewSignatureHtml } from "@/features/editor/clean";
import { staleSignatures } from "./actions";
import { blueprintSignature, blueprintSignatureRole, brandOrigin } from "./signature";

const ORIGIN = "https://mail.example.org";
/** The HTML as a browser serialises it (tables gain a tbody). */
const parsed = (h: string) => new DOMParser().parseFromString(h, "text/html").body.innerHTML;

describe("blueprintSignature", () => {
  it("links the wordmark from the app's https origin, with its alt text styled as the org line", () => {
    const html = blueprintSignature({ name: "Priya Example", role: "VP of Outreach" }, ORIGIN);
    expect(html).toContain(`<img src="${ORIGIN}/brand/wordmark-blue@3x.png" width="94" height="19" alt="Stevens Blueprint"`);
    expect(html).toContain("<strong style=\"font-weight:600\">Priya Example</strong><br>VP of Outreach");
    expect(html).toContain('<a href="https://sitblueprint.com/" style="color:#0068cc;text-decoration:none">sitblueprint.com</a>');
  });

  it("names Stevens Blueprint in text when the app isn't served over https", () => {
    const html = blueprintSignature({ name: "Priya Example", role: "Treasurer" }, undefined);
    expect(html).not.toContain("<img");
    expect(html).toContain(">Stevens Blueprint</span>");
  });

  it("escapes the name and role, which are plain text", () => {
    const html = blueprintSignature({ name: "<img src=x onerror=alert(1)>", role: "R&D \"lead\"" }, ORIGIN);
    expect(html).not.toContain("<img src=x");
    expect(html).toContain("&#60;img src=x onerror=alert(1)&#62;");
    expect(html).toContain("R&#38;D &#34;lead&#34;");
  });

  it("only uses an https origin", () => {
    expect(brandOrigin({ protocol: "https:", origin: ORIGIN })).toBe(ORIGIN);
    expect(brandOrigin({ protocol: "http:", origin: "http://127.0.0.1:5173" })).toBeUndefined();
  });

  it("comes through the signature cleaner with its layout and styles intact", () => {
    const html = blueprintSignature({ name: "Priya Example", role: "VP of Outreach" }, ORIGIN);
    expect(cleanSignatureHtml(html)).toBe(parsed(html));
  });

  it("shows links as styled spans in the preview", () => {
    const html = previewSignatureHtml(blueprintSignature({ name: "Priya Example", role: "Treasurer" }, ORIGIN), "sig-link");
    expect(html).not.toContain("<a ");
    expect(html).toContain('<span class="sig-link" style="color:#0068cc;text-decoration:none">sitblueprint.com</span>');
  });
});

describe("cleanSignatureHtml", () => {
  it("drops styles that could position, load or run anything", () => {
    const out = cleanSignatureHtml(
      '<table role="presentation" onclick="x()"><tr><td style="position:fixed;top:0;background:url(https://example.org/t.gif);color:#333;width:expression(alert(1))">Hi</td></tr></table>',
    );
    expect(out).toBe('<table><tbody><tr><td style="color:#333">Hi</td></tr></tbody></table>');
  });
});

describe("blueprintSignatureRole", () => {
  /** The signature as the mail API stores it: self-closed tags and rel added to links. */
  const STORED =
    '<table cellpadding="0" cellspacing="0" border="0" style="border-collapse:collapse;margin-top:16px"><tr><td style="font-size:14px;line-height:20px"><strong style="font-weight:600">Priya Example</strong><br />VP of Outreach &amp; Events</td></tr><tr><td style="padding:10px 0 6px"><a href="https://sitblueprint.com/" style="color:#0068cc;text-decoration:none" rel="noopener noreferrer"><img src="https://mail.sitblueprint.com/brand/wordmark-blue@3x.png" width="94" height="19" alt="Stevens Blueprint" style="display:block;border:0;width:94px;height:19px;font-size:14px;line-height:20px;font-weight:600;color:#0068cc" /></a></td></tr><tr><td style="font-size:14px;line-height:20px"><a href="https://sitblueprint.com/" style="color:#0068cc;text-decoration:none" rel="noopener noreferrer">sitblueprint.com</a></td></tr></table>';

  it("reads the role from a stored, unedited Blueprint signature", () => {
    expect(blueprintSignatureRole(STORED, "Priya Example")).toBe("VP of Outreach & Events");
  });

  it("reads the role from a freshly built signature, with or without the wordmark", () => {
    const role = "Treasurer";
    expect(blueprintSignatureRole(blueprintSignature({ name: "Priya Example", role }, ORIGIN), "Priya Example")).toBe(role);
    expect(blueprintSignatureRole(blueprintSignature({ name: "Priya Example", role }, undefined), "Priya Example")).toBe(role);
  });

  it("leaves alone a signature whose text was edited, or that belongs to another name", () => {
    expect(blueprintSignatureRole(STORED.replace("sitblueprint.com</a>", "sitblueprint.com</a> · she/her"), "Priya Example")).toBeUndefined();
    expect(blueprintSignatureRole(STORED, "Sam Example")).toBeUndefined();
    expect(blueprintSignatureRole("<p>Priya Example<br>VP of Outreach</p>", "Priya Example")).toBeUndefined();
  });

  it("leaves alone a Blueprint signature with a line added, its wordmark changed, or a link changed", () => {
    const cases = [
      STORED.replace("VP of Outreach &amp; Events</td>", "VP of Outreach &amp; Events<br />she/her</td>"),
      STORED.replace(/<img [^>]*\/>/, ""),
      STORED.replace("/brand/wordmark-blue@3x.png", "/brand/custom-logo.png"),
      STORED.replace('href="https://sitblueprint.com/" style="color:#0068cc;text-decoration:none" rel="noopener noreferrer">sitblueprint.com', 'href="https://example.org/" style="color:#0068cc;text-decoration:none" rel="noopener noreferrer">sitblueprint.com'),
      STORED.replace("VP of Outreach &amp; Events", "<em>VP of Outreach &amp; Events</em>"),
      STORED.replace("<strong", "Hi <strong"),
      STORED + "<p>Sent from my phone</p>",
    ];
    for (const html of cases) expect(blueprintSignatureRole(html, "Priya Example")).toBeUndefined();
    expect(blueprintSignatureRole(STORED.replace("Priya Example", ""), "")).toBeUndefined();
  });

  it("allows whitespace between tags and a role that contains the name", () => {
    expect(blueprintSignatureRole(STORED.replaceAll("<tr>", "\n  <tr>").replace("<td style=\"font-size:14px;line-height:20px\"><strong", "<td style=\"font-size:14px;line-height:20px\">\n<strong"), "Priya Example")).toBe("VP of Outreach & Events");
    expect(blueprintSignatureRole(STORED.replace("VP of Outreach &amp; Events", "Priya Example Fellow"), "Priya Example")).toBe("Priya Example Fellow");
  });
});

const sig = (id: string, role: string, html = blueprintSignature({ name: "Priya Example", role }, ORIGIN)) => ({ id, name: "Blueprint signature", html, isDefault: id === "a", updatedAt: "" });

describe("staleSignatures", () => {

  it("lists only unedited Blueprint signatures that show another role", () => {
    const list = [sig("a", "VP of Outreach"), sig("b", "Treasurer"), sig("c", "", "<p>Priya, by hand</p>")];
    expect(staleSignatures(list, { name: "Priya Example", role: "Treasurer" }).map((s) => s.id)).toEqual(["a"]);
    expect(staleSignatures(list, { name: "Priya Example", role: undefined })).toEqual([]);
  });

  it("lists the default signature first", () => {
    const list = [{ ...sig("x", "Secretary"), name: "Archive" }, sig("a", "VP of Outreach")];
    expect(staleSignatures(list, { name: "Priya Example", role: "Treasurer" }).map((s) => s.id)).toEqual(["a", "x"]);
  });
});
