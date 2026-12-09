import { onUnauthenticated, setTokenSource } from "@/api/client";
import type { AuthConfig } from "./config";
import { rememberReturnPath, takeReturnPath } from "./returnPath";

/** Who the browser is signed in as, from the ID token (or the local dev user). */
export interface Identity {
  name?: string;
  email?: string;
}

export interface Auth {
  readonly mode: AuthConfig["mode"];
  /** What is missing when `mode` is "misconfigured". */
  readonly problems: string[];
  identity(): Promise<Identity | undefined>;
  /** Remembers `returnTo` and goes to managed login. A no-op outside cognito mode. */
  signIn(returnTo: string): Promise<void>;
  /** Ends the session (cognito mode only); the browser lands on /logout. */
  signOut?: () => Promise<void>;
  /** On /callback: waits for the code exchange. The path to go to when signed in, else undefined. */
  completeSignIn(): Promise<string | undefined>;
  /** True once a 401 has started a redirect to managed login. */
  isRedirecting(): boolean;
  /** The API accepted the session; a later 401 may start sign-in again straight away. */
  confirmed(): void;
}

/** A 401 within this long of the last automatic sign-in shows a Sign in button instead of looping. */
const LOOP_GUARD_MS = 60_000;
const GUARD_KEY = "bp-mail:sign-in-started";

function readGuard(): number {
  try {
    return Number(window.sessionStorage.getItem(GUARD_KEY) ?? 0) || 0;
  } catch {
    return 0;
  }
}
function writeGuard(value: number | undefined): void {
  try {
    if (value === undefined) window.sessionStorage.removeItem(GUARD_KEY);
    else window.sessionStorage.setItem(GUARD_KEY, String(value));
  } catch {
    // Without storage the guard only lasts for this page load.
  }
}

function currentPath(): string {
  return window.location.pathname + window.location.search + window.location.hash;
}

function identityFromClaims(claims: Record<string, unknown>): Identity {
  const str = (k: string) => (typeof claims[k] === "string" ? (claims[k] as string) : undefined);
  const name = str("name") || [str("given_name"), str("family_name")].filter(Boolean).join(" ") || undefined;
  return { name, email: str("email") };
}

/** Sets up the API token for the chosen mode. Call once, before the first render. */
export function createAuth(config: AuthConfig): Auth {
  if (config.mode === "local") {
    setTokenSource(async () => `local-dev:${config.user}`);
    return {
      mode: "local",
      problems: [],
      identity: async () => ({ name: config.user }),
      signIn: async () => undefined,
      completeSignIn: async () => "/",
      isRedirecting: () => false,
      confirmed: () => undefined,
    };
  }

  if (config.mode === "misconfigured") {
    setTokenSource(async () => undefined, { required: true });
    return {
      mode: "misconfigured",
      problems: config.problems,
      identity: async () => undefined,
      signIn: async () => undefined,
      completeSignIn: async () => undefined,
      isRedirecting: () => false,
      confirmed: () => undefined,
    };
  }

  const sdk = import("./cognito").then((m) => {
    m.configure(config, window.location.origin);
    return m;
  });
  let redirecting = false;

  const signIn = async (returnTo: string) => {
    rememberReturnPath(returnTo);
    redirecting = true;
    try {
      await (await sdk).startSignIn();
    } catch (err) {
      redirecting = false;
      throw err;
    }
  };

  setTokenSource(async () => (await (await sdk).idToken())?.token, { required: true });
  onUnauthenticated(() => {
    if (redirecting) return;
    const last = readGuard();
    if (last && Date.now() - last < LOOP_GUARD_MS) return; // The page offers a Sign in button instead.
    writeGuard(Date.now());
    void signIn(currentPath()).catch(() => undefined);
  });

  return {
    mode: "cognito",
    problems: [],
    identity: async () => {
      const t = await (await sdk).idToken();
      return t ? identityFromClaims(t.claims) : undefined;
    },
    signIn,
    signOut: async () => {
      redirecting = true;
      await (await sdk).endSession();
    },
    completeSignIn: async () => {
      const t = await (await sdk).idToken();
      return t ? takeReturnPath() : undefined;
    },
    isRedirecting: () => redirecting,
    confirmed: () => writeGuard(undefined),
  };
}
