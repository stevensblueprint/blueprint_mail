// @vitest-environment happy-dom
import { describe, expect, it } from "vitest";
import { appendSignature, cleanHtml, isBlankHtml, safeHref } from "./clean";
import { blueprintSignature } from "@/features/profile/signature";

describe("cleanHtml", () => {
  it("keeps the formatting the mail API allows", () => {
    const html =
      '<h2>Plan</h2><p><strong>Bold</strong> <em>it</em> <u>u</u> <s>s</s> <a href="https://example.org/a">link</a></p>' +
      "<ul><li><p>one</p></li></ul><ol><li><p>two</p></li></ol><blockquote><p>quote</p></blockquote><hr>";
    expect(cleanHtml(html)).toBe(html);
  });

  it("removes scripts, styles, event handlers and unknown attributes", () => {
    const out = cleanHtml(
      '<style>p{color:red}</style><p class="x" onclick="alert(1)" style="color:red">Hi<script>alert(1)</script></p><iframe></iframe>',
    );
    expect(out).toBe("<p>Hi</p>");
  });

  it("unwraps links with unsafe or missing targets and normalises bare domains", () => {
    expect(cleanHtml('<p><a href="javascript:alert(1)">bad</a> <a>none</a> <a href="example.org">ok</a></p>')).toBe(
      '<p>bad none <a href="https://example.org/">ok</a></p>',
    );
  });

  it("keeps https and data images and drops http, cid and tracking sources", () => {
    const out = cleanHtml(
      '<p><img src="https://example.org/logo.png" alt="Logo" width="80" onerror="x()"><img src="http://example.org/x.gif"><img src="cid:abc"><img src="data:image/png;base64,iVBORw0KGgo="></p>',
    );
    expect(out).toBe('<p><img src="https://example.org/logo.png" alt="Logo" width="80"><img src="data:image/png;base64,iVBORw0KGgo="></p>');
  });

  it("cleans a Word paste: Office tags, comments, list bullets and mso styles", () => {
    const word = `<html xmlns:o="urn:schemas-microsoft-com:office:office"><head><meta name=Generator content="Microsoft Word 15"><style>/* Style Definitions */ p.MsoNormal{margin:0}</style></head>
<body lang=EN-US><!--StartFragment--><p class=MsoNormal><b><span style='font-family:"Calibri",sans-serif'>Dear Priya,</span></b><o:p></o:p></p>
<p class=MsoListParagraphCxSpFirst style='mso-list:l0 level1 lfo1'><![if !supportLists]><span style='mso-list:Ignore'>·<span style='font:7.0pt "Times New Roman"'>&nbsp;&nbsp;</span></span><![endif]>First shift<o:p></o:p></p>
<p class=MsoNormal><span style='mso-bidi-font-weight:bold;font-style:italic'>Thanks</span></p><!--EndFragment--></body></html>`;
    expect(cleanHtml(word)).toBe("<p><strong>Dear Priya,</strong></p>\n<p>First shift</p>\n<p><em>Thanks</em></p>");
  });

  it("cleans a Google Docs paste: the outer non-bold <b> wrapper and styled spans", () => {
    const docs =
      '<meta charset="utf-8"><b style="font-weight:normal;" id="docs-internal-guid-1234"><p dir="ltr" style="line-height:1.38;margin-top:0pt;"><span style="font-size:11pt;font-family:Arial;font-weight:700;">Bold</span><span style="font-size:11pt;font-family:Arial;font-weight:400;"> and </span><span style="font-size:11pt;font-style:italic;text-decoration:underline;">both</span></p></b>';
    expect(cleanHtml(docs)).toBe("<p><strong>Bold</strong> and <em><u>both</u></em></p>");
  });

  it("cleans a Gmail paste: div lines become paragraphs and wrappers are unwrapped", () => {
    const gmail =
      '<div dir="ltr"><div>Hi Marcus,</div><div><br></div><div>See <a href="https://www.google.com/url?q=https://example.org" target="_blank">this</a>.</div><div class="gmail_signature"><div><font color="#888888">Alice</font></div></div></div>';
    expect(cleanHtml(gmail)).toBe(
      '<p>Hi Marcus,</p><p><br></p><p>See <a href="https://www.google.com/url?q=https://example.org">this</a>.</p><p>Alice</p>',
    );
  });

  it("maps legacy tags to their modern equivalents", () => {
    expect(cleanHtml("<p><b>b</b><i>i</i><strike>s</strike><del>d</del></p><h5>small</h5>")).toBe(
      "<p><strong>b</strong><em>i</em><s>s</s><s>d</s></p><h3>small</h3>",
    );
  });
});

describe("safeHref", () => {
  it.each([
    ["https://example.org/path?q=1", "https://example.org/path?q=1"],
    ["example.org", "https://example.org/"],
    ["www.example.org/apply", "https://www.example.org/apply"],
    ["priya@harborlight.example.org", "mailto:priya@harborlight.example.org"],
    ["mailto:hello@example.org", "mailto:hello@example.org"],
    ["tel:+15550100", "tel:+15550100"],
  ])("accepts %s", (input, expected) => {
    expect(safeHref(input)).toBe(expected);
  });

  it.each(["javascript:alert(1)", "data:text/html,hi", "not a link", "", "https://", "ftp://example.org", "mailto:"])(
    "rejects %s",
    (input) => {
      expect(safeHref(input)).toBeUndefined();
    },
  );
});

describe("isBlankHtml", () => {
  it("treats empty paragraphs and non-breaking spaces as blank", () => {
    expect(isBlankHtml("<p></p><p>&nbsp;</p>")).toBe(true);
  });
  it("treats text or an image as content", () => {
    expect(isBlankHtml("<p>Hi</p>")).toBe(false);
    expect(isBlankHtml('<p><img src="https://example.org/a.png"></p>')).toBe(false);
  });
});

describe("appendSignature", () => {
  const blueprint = blueprintSignature({ name: "Pat Lee", role: "Treasurer" }, "https://mail.example.org");

  it("puts the Blueprint signature right under the body, on its own 16px margin, with no blank line", () => {
    expect(appendSignature("<p>Thanks!</p>", blueprint)).toBe(`<p>Thanks!</p>${blueprint}`);
  });

  it("gives a signature without its own top margin one", () => {
    expect(appendSignature("<p>Thanks!</p>", "<p>Pat</p>")).toBe('<p>Thanks!</p><div style="margin-top:16px"><p>Pat</p></div>');
  });

  it("drops empty lines left at the end of the body", () => {
    expect(appendSignature("<p>Thanks!</p><p><br></p><p></p> ", blueprint)).toBe(`<p>Thanks!</p>${blueprint}`);
    expect(appendSignature("<p>Thanks!</p><p><br></p><p>PS</p>", "<p>Pat</p>")).toContain("<p><br></p><p>PS</p>");
  });

  it("leaves a body without a signature as it is", () => {
    expect(appendSignature("<p>Thanks!</p><p><br></p>", "")).toBe("<p>Thanks!</p><p><br></p>");
  });
});
