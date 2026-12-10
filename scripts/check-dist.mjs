#!/usr/bin/env node
/**
 * Checks a production build before it ships: the licence files are present, the wordmark that sent
 * signatures link to is still at its address, and the dev-only stress data (src/dev/stress.ts) and
 * compose harness (harness-compose.html) are absent.
 *
 *   node scripts/check-dist.mjs [dir]   default dir: dist
 */
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";

const dist = path.resolve(process.argv[2] ?? "dist");
const problems = [];

if (!existsSync(path.join(dist, "index.html"))) problems.push(`${dist} has no index.html. Run the build first.`);

// Emails already sent load brand/wordmark-blue@3x.png from the live site, so it must never move.
for (const file of ["THIRD_PARTY_NOTICES.txt", "fonts/OFL.txt", "brand/wordmark-blue@3x.png"]) {
  if (!existsSync(path.join(dist, file))) problems.push(`${file} is missing.`);
}
if (existsSync(path.join(dist, "harness-compose.html"))) problems.push("harness-compose.html is in the build.");

// Literals that only the dev-only modules contain.
const DEV_ONLY = [
  { what: "the stress data (src/dev/stress.ts)", markers: ["rows1000", "volunteer hours"] },
  { what: "the compose harness (src/features/compose/harness/)", markers: ["hx-subject", "hx-thread"] },
];

function* files(dir) {
  for (const name of readdirSync(dir)) {
    const full = path.join(dir, name);
    if (statSync(full).isDirectory()) yield* files(full);
    else if (/\.(js|css|html)$/.test(name)) yield full;
  }
}

if (existsSync(dist)) {
  for (const file of files(dist)) {
    const text = readFileSync(file, "utf8");
    for (const { what, markers } of DEV_ONLY) {
      const hit = markers.find((m) => text.includes(m));
      if (hit) problems.push(`${path.relative(dist, file)} contains ${what} ("${hit}").`);
    }
  }
}

if (problems.length) {
  for (const p of problems) console.error(`check-dist: ${p}`);
  process.exit(1);
}
console.log(`check-dist: ok (${path.relative(process.cwd(), dist) || "."})`);
