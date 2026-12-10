/**
 * Amplify v6: Cognito managed login with the
 * authorization code grant and PKCE. Loaded only in cognito mode, so local development never
 * pulls Amplify in. Amplify keeps the tokens in localStorage and refreshes them.
 */
import { Amplify } from "aws-amplify";
import { fetchAuthSession, signInWithRedirect, signOut } from "aws-amplify/auth";
import "aws-amplify/auth/enable-oauth-listener";

export interface IdToken {
  token: string;
  claims: Record<string, unknown>;
}

export function configure(c: { userPoolId: string; clientId: string; domain: string }, origin: string): void {
  Amplify.configure({
    Auth: {
      Cognito: {
        userPoolId: c.userPoolId,
        userPoolClientId: c.clientId,
        loginWith: {
          oauth: {
            domain: c.domain,
            scopes: ["openid", "email", "profile"],
            redirectSignIn: [`${origin}/callback`],
            redirectSignOut: [`${origin}/logout`],
            responseType: "code",
          },
        },
      },
    },
  });
}

/** The current ID token, refreshed by Amplify when it has expired. Waits for a sign-in that is still finishing. */
export async function idToken(): Promise<IdToken | undefined> {
  try {
    const session = await fetchAuthSession();
    const id = session.tokens?.idToken;
    return id ? { token: id.toString(), claims: id.payload as Record<string, unknown> } : undefined;
  } catch {
    return undefined;
  }
}

/** Goes to managed login. Resolves only if the browser did not navigate away. */
export async function startSignIn(): Promise<void> {
  try {
    await signInWithRedirect();
  } catch (err) {
    // A session Amplify still holds but the API no longer accepts: end it, which lands on /logout.
    if (err instanceof Error && err.name === "UserAlreadyAuthenticatedException") await signOut();
    else throw err;
  }
}

/** Ends this device's session and the managed login session, then returns to /logout. Not global. */
export async function endSession(): Promise<void> {
  await signOut();
}
