import { configDefaults, defineConfig, mergeConfig } from "vitest/config";
import viteConfig from "./vite.config.ts";

// Unit and component tests. Playwright owns e2e/ (npm run e2e).
export default mergeConfig(
  viteConfig,
  defineConfig({
    test: {
      exclude: [...configDefaults.exclude, "e2e/**"],
      setupFiles: ["./src/test/setup.ts"],
      // Dates are shown in the viewer's time zone; tests pin the club's, so they pass on any machine.
      env: { TZ: "America/New_York" },
    },
  }),
);
