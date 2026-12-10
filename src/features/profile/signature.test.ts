// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { cleanSignatureHtml, previewSignatureHtml } from "@/features/editor/clean";
import { blueprintSignature, brandOrigin } from "./signature";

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
