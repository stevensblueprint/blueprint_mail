#!/usr/bin/env node
/**
 * Writes public/THIRD_PARTY_NOTICES.txt, which Vite copies into dist/ so the deployed site carries
 * the licences of everything it ships besides its own code.
 *
 *   node scripts/notices.mjs write   regenerate the file (npm run notices)
 *   node scripts/notices.mjs check   fail when the file is out of date (npm run notices:check)
 *
 * Packages come from package-lock.json: every installed package outside the dev tree, plus the
 * build tools whose code ends up in the output (BUILD_TOOLS). The text for each package is its own
 * LICENSE/LICENCE/COPYING and NOTICE files, read from node_modules. Packages with identical licence
 * text are grouped so a shared Apache-2.0 or MIT text appears once per distinct copyright.
 *
 * vite.config.ts checks the other direction at build time: every package in the bundle must have
 * an entry here, so a new dependency fails the build until this file is regenerated.
 */
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const OUT = path.join(root, "public/THIRD_PARTY_NOTICES.txt");

/**
 * Dev dependencies whose code is part of the built site. `cut` trims a licence file at a heading
 * that starts the tool's own bundled-dependency appendix, which covers code that is not shipped.
 */
const BUILD_TOOLS = [
  { name: "vite", why: "module preload helpers", cut: "# Licenses of bundled dependencies" },
  { name: "rolldown", why: "bundler runtime helpers" },
  { name: "tailwindcss", why: "generated layout utilities in the CSS" },
];

const LICENSE_FILE = /^(licen[cs]e|copying)(\.(md|txt))?$/i;
const NOTICE_FILE = /^notice(\.(md|txt))?$/i;

function readText(file) {
  return readFileSync(file, "utf8").replace(/\r\n?/g, "\n").replace(/[ \t]+$/gm, "").trim();
}

function filesIn(dir, pattern) {
  return readdirSync(dir)
    .filter((f) => pattern.test(f))
    .toSorted()
    .map((f) => readText(path.join(dir, f)));
}

/**
 * The standard text for a package that declares a licence but ships no file, taken from another
 * package. MIT text gets the package's own author on its copyright line; Apache-2.0 has none.
 */
function fallbackText(target, packages) {
  if (target.spdx === "MIT") {
    const mit = packages.find((p) => p.spdx === "MIT" && p.licenseTexts.length === 1 && /^MIT License\n\nCopyright .*$/m.test(p.licenseTexts[0]));
    const holder = target.author ?? `the ${target.name} contributors`;
    return mit?.licenseTexts[0].replace(/^Copyright .*$/m, `Copyright (c) ${holder}`);
  }
  if (target.spdx === "Apache-2.0") {
    const donor = packages.find((p) => p.spdx === "Apache-2.0" && p.licenseTexts.length === 1 && /^Apache License\n\s*Version 2\.0/.test(p.licenseTexts[0]));
    return donor?.licenseTexts[0];
  }
  return undefined;
}

function authorOf(pkg) {
  const a = pkg.author;
  const name = typeof a === "string" ? a.replace(/\s*[<(].*$/, "") : a?.name;
  return name?.trim() || undefined;
}

function repoUrl(pkg) {
  const r = typeof pkg.repository === "string" ? pkg.repository : pkg.repository?.url;
  if (!r) return pkg.homepage;
  return r.replace(/^git\+/, "").replace(/\.git$/, "").replace(/^git:\/\//, "https://").replace(/^github:/, "https://github.com/");
}

function collect() {
  const lock = JSON.parse(readFileSync(path.join(root, "package-lock.json"), "utf8"));
  const entries = Object.entries(lock.packages).filter(([key, meta]) => key && !meta.dev && existsSync(path.join(root, key)));
  const tools = new Map(BUILD_TOOLS.map((t) => [`node_modules/${t.name}`, t]));
  for (const key of tools.keys()) {
    if (!lock.packages[key]) throw new Error(`notices: ${key} is not in package-lock.json`);
    entries.push([key, lock.packages[key]]);
  }

  const packages = entries.map(([key, meta]) => {
    const dir = path.join(root, key);
    const pkg = JSON.parse(readFileSync(path.join(dir, "package.json"), "utf8"));
    const tool = tools.get(key);
    let licenseTexts = filesIn(dir, LICENSE_FILE);
    if (tool?.cut) licenseTexts = licenseTexts.map((t) => (t.includes(tool.cut) ? t.slice(0, t.indexOf(tool.cut)).trim() : t));
    return {
      id: `${pkg.name}@${pkg.version}`,
      name: pkg.name,
      spdx: typeof pkg.license === "string" ? pkg.license : (meta.license ?? "UNKNOWN"),
      url: repoUrl(pkg),
      author: authorOf(pkg),
      tool,
      licenseTexts,
      noticeTexts: filesIn(dir, NOTICE_FILE),
    };
  });

  for (const p of packages) {
    if (p.licenseTexts.length) continue;
    const text = fallbackText(p, packages);
    if (!text) throw new Error(`notices: ${p.id} declares ${p.spdx} but ships no licence file, and no standard text is available`);
    p.licenseTexts = [text];
    p.noFile = true;
  }
  return packages.toSorted((a, b) => a.id.localeCompare(b.id));
}

function render(packages) {
  const groups = new Map();
  for (const p of packages) {
    const text = p.licenseTexts.join("\n\n---\n\n");
    const group = groups.get(text) ?? { text, spdx: new Set(), members: [] };
    group.spdx.add(p.spdx);
    group.members.push(p);
    groups.set(text, group);
  }
  const notices = packages.filter((p) => p.noticeTexts.length);
  const rule = "=".repeat(78);
  const thin = "-".repeat(78);

  const out = [
    "THIRD-PARTY NOTICES FOR BLUEPRINT MAIL",
    rule,
    "",
    "Blueprint Mail's own code is under the MIT licence (LICENSE in the source repository).",
    "This file covers everything else the site ships: brand artwork, the Inter typeface and",
    "the open source packages bundled into its JavaScript and CSS.",
    "",
    "Generated by scripts/notices.mjs from package-lock.json. Run `npm run notices` after",
    "changing dependencies.",
    "",
    "",
    "BRAND ARTWORK",
    thin,
    "",
    "The Blueprint logo mark and the \"blueprint\" wordmark are Blueprint's shared marks,",
    "used by the Stevens Blueprint chapter. They are not covered by the MIT licence.",
    "",
    "Byte (including its SVG drawing), the voxel duck (including the walking sprite), the",
    "favicons and app icon, and the other Stevens Blueprint artwork:",
    "Copyright (c) 2026 Stevens Blueprint. All rights reserved. Not covered by the MIT licence.",
    "",
    "Details: ASSETS.md in the source repository.",
    "",
    "",
    "INTER TYPEFACE",
    thin,
    "",
    "fonts/inter-400.woff2, fonts/inter-500.woff2, fonts/inter-600.woff2",
    "Inter 4.001, Copyright (c) 2016 The Inter Project Authors (https://github.com/rsms/inter).",
    "Unmodified. Licensed under the SIL Open Font License, Version 1.1; the full text is in",
    "fonts/OFL.txt.",
    "",
    "",
    "OPEN SOURCE PACKAGES",
    thin,
    "",
    `${packages.length} packages. Packages that ship identical licence text are listed together,`,
    "followed by that text. Build tools are marked with the part of their code that is shipped.",
    "A package marked \"no licence file\" declares its licence in package.json without shipping",
    "the text; the standard text for that licence is shown.",
  ];

  let n = 0;
  for (const g of groups.values()) {
    n += 1;
    out.push("", "", `[${n}] ${[...g.spdx].toSorted().join(", ")}`, thin);
    for (const p of g.members) {
      const notes = [p.tool && `build tool: ${p.tool.why}`, p.noFile && "no licence file"].filter(Boolean);
      out.push(`  - ${p.id}${notes.length ? `  (${notes.join("; ")})` : ""}${p.url ? `\n      ${p.url}` : ""}`);
    }
    out.push("", g.text);
  }

  if (notices.length) {
    out.push("", "", "NOTICE FILES", thin);
    for (const p of notices) out.push("", `${p.id}:`, "", ...p.noticeTexts);
  }
  return `${out.join("\n")}\n`;
}

const mode = process.argv[2];
const text = render(collect());
if (mode === "write") {
  writeFileSync(OUT, text);
  console.log(`notices: wrote ${path.relative(root, OUT)} (${text.length} bytes)`);
} else if (mode === "check") {
  const current = existsSync(OUT) ? readFileSync(OUT, "utf8") : "";
  if (current !== text) {
    console.error(`notices: ${path.relative(root, OUT)} is out of date with package-lock.json. Run "npm run notices".`);
    process.exit(1);
  }
  console.log("notices: ok");
} else {
  console.error("usage: node scripts/notices.mjs write|check");
  process.exit(2);
}
