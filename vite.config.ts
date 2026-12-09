import { defineConfig, type Plugin } from "vite";
import react from "@vitejs/plugin-react-swc";
import tailwindcss from "@tailwindcss/vite";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";

const root = import.meta.dirname;

/** `name@version` of the installed package that a bundled module comes from, or undefined for app code. */
function packageOf(id: string, cache: Map<string, string>): string | undefined {
  let dir: string;
  if (id.startsWith("\0")) {
    // Helpers that Vite and Rolldown inject, such as "\0vite/preload-helper.js".
    dir = path.join(root, "node_modules", id.slice(1).split("/")[0]!);
  } else {
    const at = id.lastIndexOf("/node_modules/");
    if (at < 0) return undefined;
    const rest = id.slice(at + "/node_modules/".length).split("/");
    dir = id.slice(0, at) + "/node_modules/" + rest.slice(0, rest[0]!.startsWith("@") ? 2 : 1).join("/");
  }
  const known = cache.get(dir);
  if (known) return known;
  const manifest = path.join(dir, "package.json");
  if (!existsSync(manifest)) throw new Error(`Can't find the package for bundled module ${id}`);
  const pkg = JSON.parse(readFileSync(manifest, "utf8")) as { name: string; version: string };
  const found = `${pkg.name}@${pkg.version}`;
  cache.set(dir, found);
  return found;
}

/**
 * Fails the build when a bundled package has no entry in public/THIRD_PARTY_NOTICES.txt, so the
 * deployed site always carries the licence of every package it ships. Fix with `npm run notices`.
 */
function noticesCoverBundle(): Plugin {
  return {
    name: "notices-cover-bundle",
    apply: "build",
    generateBundle(_options, bundle) {
      const notices = readFileSync(path.join(root, "public/THIRD_PARTY_NOTICES.txt"), "utf8");
      const listed = new Set([...notices.matchAll(/^ {2}- (\S+)/gm)].map((m) => m[1]));
      const cache = new Map<string, string>();
      const missing = new Set<string>();
      for (const file of Object.values(bundle)) {
        if (file.type !== "chunk") continue;
        for (const id of file.moduleIds) {
          const pkg = packageOf(id, cache);
          if (pkg && !listed.has(pkg)) missing.add(pkg);
        }
      }
      if (missing.size) {
        this.error(`public/THIRD_PARTY_NOTICES.txt has no entry for ${[...missing].toSorted().join(", ")}. Run "npm run notices".`);
      }
    },
  };
}

// In development, /api goes to the local mail API (lambda/mail-function: npm run dev).
// MAIL_API_PORT and PORT let two copies run side by side.
export default defineConfig({
  plugins: [react(), tailwindcss(), noticesCoverBundle()],
  resolve: { alias: { "@": path.resolve(root, "src") } },
  server: {
    host: "127.0.0.1",
    port: Number(process.env.PORT ?? 5178),
    strictPort: Boolean(process.env.PORT),
    proxy: { "/api": { target: `http://127.0.0.1:${process.env.MAIL_API_PORT ?? 8787}`, changeOrigin: false } },
  },
  build: {
    rolldownOptions: {
      output: {
        codeSplitting: {
          groups: [
            // Changes only when React is upgraded, so it stays cached across deploys.
            { name: "react", test: /[\\/]node_modules[\\/](react|react-dom|scheduler)[\\/]/ },
            // TipTap and ProseMirror: loaded with the composer or settings, never on first paint.
            { name: "editor", test: /[\\/]node_modules[\\/](@tiptap|prosemirror-[a-z-]+|linkifyjs|orderedmap|rope-sequence|w3c-keyname|fast-equals)[\\/]/ },
          ],
        },
      },
    },
  },
});
