/**
 * How the app signs in, decided once from Vite env at build time:
 *  - local: development server only, with VITE_LOCAL_DEV_USER set. The local mail API accepts
 *    `local-dev:<user>`; Amplify is never loaded. A production build ignores VITE_LOCAL_DEV_USER.
 *  - cognito: managed login (authorization code + PKCE) with the three VITE_COGNITO_* values.
 *  - misconfigured: neither is complete; the app shows what is missing instead of a broken sign-in.
 */
export type AuthConfig =
  | { mode: "local"; user: string }
  | { mode: "cognito"; userPoolId: string; clientId: string; domain: string }
  | { mode: "misconfigured"; problems: string[] };

const LOCAL_USER = /^[a-z][a-z0-9_-]{0,63}$/;
const USER_POOL_ID = /^[a-z]{2}-[a-z]+-\d_[0-9A-Za-z]{1,55}$/;
const CLIENT_ID = /^[0-9a-z]{1,128}$/;
const HOST = /^(?=.{1,253}$)[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?(?:\.[a-z0-9](?:[a-z0-9-]{0,61}[a-z0-9])?)+$/;

function text(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

/** The stack's MailCognitoDomain output is a URL (https://auth.example.org); Amplify wants the host. */
function cognitoHost(value: string): string {
  return value.replace(/^https:\/\//i, "").replace(/\/$/, "");
}

/** `dev` is `import.meta.env.DEV`: only the development server may use the local dev user. */
export function readAuthConfig(env: Record<string, unknown>, { dev }: { dev: boolean }): AuthConfig {
  const local = text(env.VITE_LOCAL_DEV_USER);
  if (local && dev) {
    return LOCAL_USER.test(local)
      ? { mode: "local", user: local }
      : { mode: "misconfigured", problems: ["VITE_LOCAL_DEV_USER must be a seeded user name such as alice."] };
  }

  const userPoolId = text(env.VITE_COGNITO_USER_POOL_ID);
  const clientId = text(env.VITE_COGNITO_CLIENT_ID);
  const domain = cognitoHost(text(env.VITE_COGNITO_DOMAIN));
  const problems: string[] = [];
  if (!userPoolId) problems.push("VITE_COGNITO_USER_POOL_ID isn’t set.");
  else if (!USER_POOL_ID.test(userPoolId)) problems.push("VITE_COGNITO_USER_POOL_ID doesn’t look like a user pool ID (us-east-1_AbC123).");
  if (!clientId) problems.push("VITE_COGNITO_CLIENT_ID isn’t set.");
  else if (!CLIENT_ID.test(clientId)) problems.push("VITE_COGNITO_CLIENT_ID doesn’t look like an app client ID.");
  if (!domain) problems.push("VITE_COGNITO_DOMAIN isn’t set.");
  else if (!HOST.test(domain)) problems.push("VITE_COGNITO_DOMAIN must be the managed login host, such as auth.example.org, with no path.");
  return problems.length ? { mode: "misconfigured", problems } : { mode: "cognito", userPoolId, clientId, domain };
}
