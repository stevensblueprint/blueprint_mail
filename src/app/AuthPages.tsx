import { useEffect, useState } from "react";
import { Button } from "@/design";
import { useAuth } from "@/auth/AuthContext";
import type { Identity } from "@/auth/auth";
import { navigate } from "@/lib/router";
import { PageLoading, PageState } from "./PageState";

function currentPath(): string {
  return window.location.pathname + window.location.search + window.location.hash;
}

/** A button that goes to managed login; keeps the user informed if the redirect fails. */
function SignInButton({ returnTo, children = "Sign in" }: { returnTo: string; children?: string }) {
  const auth = useAuth();
  const [pending, setPending] = useState(false);
  const [failed, setFailed] = useState(false);
  if (auth.mode === "local") {
    return <Button variant="primary" onClick={() => navigate("/")}>Go to the inbox</Button>;
  }
  return (
    <span className="grid justify-items-center gap-2">
      <Button
        variant="primary"
        disabled={pending}
        onClick={() => {
          setPending(true);
          setFailed(false);
          auth.signIn(returnTo).catch(() => {
            setPending(false);
            setFailed(true);
          });
        }}
      >
        {pending ? "Opening sign-in" : children}
      </Button>
      {failed ? (
        <span className="text-danger" role="alert">
          Couldn’t open the sign-in page. Check your connection and try again.
        </span>
      ) : null}
    </span>
  );
}

/** /callback: managed login sends the browser here with a code; Amplify exchanges it. */
export function CallbackPage() {
  const auth = useAuth();
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    void auth.completeSignIn().then((to) => {
      if (!live) return;
      if (to) navigate(to, { replace: true });
      else setFailed(true);
    });
    return () => {
      live = false;
    };
  }, [auth]);
  if (!failed) {
    return (
      <PageLoading>
        Finishing sign-in
      </PageLoading>
    );
  }
  return (
    <PageState title="Sign-in didn’t finish" tabTitle="Sign in" action={<SignInButton returnTo="/">Try again</SignInButton>}>
      Try signing in again. If it keeps happening, ask an <EBoard /> admin to check your account.
    </PageState>
  );
}

/** Keeps "E-Board" on one line in centred copy. */
const EBoard = () => <span className="whitespace-nowrap">E-Board</span>;

/** The Cognito group that grants access, kept on one line so an admin can read it exactly. */
const GROUP = () => <span className="whitespace-nowrap">eboard-mail</span>;

/** /logout: where managed login returns after Sign out. */
export function SignedOutPage() {
  return (
    <PageState title="You’re signed out" art="scene" tabTitle="Sign in" action={<SignInButton returnTo="/" />}>
      Sign in again to get back to the shared inbox.
    </PageState>
  );
}

/** A 401 that did not start a redirect (the loop guard tripped, or the redirect failed). */
export function SignInPage() {
  return (
    <PageState title="Your session ended" art="scene" tabTitle="Sign in" action={<SignInButton returnTo={currentPath()} />}>
      Sign in again to pick up where you left off. Drafts saved on this device are still here.
    </PageState>
  );
}

/** The API answered 403: signed in to the shared pool, but not in the eboard-mail group. */
export function NoAccessPage({ onRetry }: { onRetry: () => void }) {
  const auth = useAuth();
  const [who, setWho] = useState<Identity>();
  useEffect(() => {
    let live = true;
    void auth.identity().then((i) => live && setWho(i));
    return () => {
      live = false;
    };
  }, [auth]);
  const name = who?.name && who.email ? `${who.name} (${who.email})` : (who?.email ?? who?.name);
  const signOut = auth.signOut;
  return (
    <PageState
      title="You don’t have access yet"
      action={
        signOut ? (
          <Button variant="primary" onClick={() => void signOut()}>
            Sign out
          </Button>
        ) : (
          <Button onClick={onRetry}>Try again</Button>
        )
      }
    >
      {name ? <>You’re signed in as {name}. </> : null}
      Ask an <EBoard /> admin to add you to the <GROUP /> group. Then sign out and sign in again.
    </PageState>
  );
}

/** Built without VITE_LOCAL_DEV_USER and without a complete set of VITE_COGNITO_* values. */
export function MisconfiguredPage({ problems }: { problems: string[] }) {
  return (
    <PageState title="Sign-in isn’t set up">
      {problems.join(" ")} Set these values when you build the app. The README says where each one comes from.
    </PageState>
  );
}
