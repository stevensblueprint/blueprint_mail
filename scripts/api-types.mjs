#!/usr/bin/env node
/**
 * Keeps the files this app shares with the mail service identical to the backend's
 * (blueprint_infra_cdk/lambda/mail-function):
 *   src/api/types.ts                     from src/api-types.ts, the API contract
 *   src/features/thread/attributions.ts  from src/mime/attributions.ts, the reply attribution patterns
 *
 *   node scripts/api-types.mjs check   fails when a copy drifted (from the backend file when it is
 *                                       checked out next to this repo, else from its recorded hash)
 *   node scripts/api-types.mjs sync    copies the backend files and records their hashes
 *
 * MAIL_FUNCTION_DIR overrides where lambda/mail-function is; MAIL_API_TYPES_PATH overrides the
 * contract file alone.
 */
import { createHash } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mailFunction = path.resolve(root, process.env.MAIL_FUNCTION_DIR ?? "../blueprint_infra_cdk/lambda/mail-function");
const SHARED = [
  {
    local: "src/api/types.ts",
    hash: "src/api/types.sha256",
    backend: path.resolve(root, process.env.MAIL_API_TYPES_PATH ?? path.join(mailFunction, "src/api-types.ts")),
  },
  {
    local: "src/features/thread/attributions.ts",
    hash: "src/features/thread/attributions.sha256",
    backend: path.join(mailFunction, "src/mime/attributions.ts"),
  },
];
const sha = (buf) => createHash("sha256").update(buf).digest("hex");

const mode = process.argv[2];
if (mode === "sync") {
  const missing = SHARED.filter((f) => !existsSync(f.backend));
  if (missing.length) {
    for (const f of missing) console.error(`api-types: backend file not found at ${f.backend}`);
    process.exit(1);
  }
  for (const f of SHARED) {
    const body = readFileSync(f.backend);
    writeFileSync(path.join(root, f.local), body);
    writeFileSync(path.join(root, f.hash), `${sha(body)}\n`);
    console.log(`api-types: copied ${f.backend} to ${f.local} and recorded sha256 ${sha(body)}`);
  }
} else if (mode === "check") {
  let failed = false;
  for (const f of SHARED) {
    const mine = readFileSync(path.join(root, f.local));
    const recorded = readFileSync(path.join(root, f.hash), "utf8").trim();
    if (sha(mine) !== recorded) {
      console.error(`api-types: ${f.local} (sha256 ${sha(mine)}) does not match ${f.hash} (${recorded}). Change the backend file, then run "npm run api-types:sync".`);
      failed = true;
    }
    if (existsSync(f.backend)) {
      if (!readFileSync(f.backend).equals(mine)) {
        console.error(`api-types: ${f.local} differs from ${f.backend}. Run "npm run api-types:sync".`);
        failed = true;
      } else console.log(`api-types: ${f.local} is identical to the backend file.`);
    } else {
      console.log(`api-types: backend file not found at ${f.backend}; checked ${f.local} against its recorded hash only.`);
    }
  }
  if (failed) process.exit(1);
  console.log("api-types: ok");
} else {
  console.error("usage: node scripts/api-types.mjs check|sync");
  process.exit(2);
}
