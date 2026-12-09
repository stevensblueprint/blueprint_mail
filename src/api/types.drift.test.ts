import { createHash } from "node:crypto";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// src/api/types.ts is a byte-for-byte copy of the backend contract. Update both with
// `npm run api-types:sync` (it also records the hash below).
const root = path.resolve(import.meta.dirname, "../..");
const local = readFileSync(path.join(root, "src/api/types.ts"));
const backendPath = path.resolve(
  root,
  process.env.MAIL_API_TYPES_PATH ?? "../blueprint_infra_cdk/lambda/mail-function/src/api-types.ts",
);
const backendPresent = existsSync(backendPath);

describe("API types", () => {
  it("match the hash recorded in src/api/types.sha256 (works without the backend checkout)", () => {
    const recorded = readFileSync(path.join(root, "src/api/types.sha256"), "utf8").trim();
    expect(createHash("sha256").update(local).digest("hex")).toBe(recorded);
  });

  it.skipIf(!backendPresent)(
    `are identical to the backend api-types.ts${backendPresent ? "" : ` (SKIPPED: not found at ${backendPath}; set MAIL_API_TYPES_PATH)`}`,
    () => {
      expect(local.toString("utf8")).toBe(readFileSync(backendPath, "utf8"));
    },
  );
});
