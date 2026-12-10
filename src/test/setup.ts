import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";

// Component tests opt in to a DOM with `// @vitest-environment happy-dom`; unmount after each one.
afterEach(async () => {
  if (typeof document === "undefined") return;
  const { cleanup } = await import("@testing-library/react");
  cleanup();
});
