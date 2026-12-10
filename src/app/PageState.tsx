import type { ReactNode } from "react";
import { BrandLockup, BrandMark, DuckArt, DuckScene } from "@/design";
import { APP_NAME, documentTitle, useDocumentTitle } from "./title";

/**
 * Full-page message used before the inbox can render (sign-in, no access, errors, not found):
 * the website's blue field with the white lockup pinned at the top, then one heading, one sentence
 * and the fix, centred in the space below it.
 *
 * `art="scene"` (sign-in, signed out): the duck walks across its island. `art="duck"` (problems: no
 * access, not found, errors): the duck stands still. Either sits beside the message on a wide
 * screen and directly under it on a phone, where message and art are centred as one group.
 */
export function PageState({
  title,
  children,
  action,
  announce = true,
  art = "duck",
  tabTitle,
}: {
  title: string;
  children: ReactNode;
  action?: ReactNode;
  /** False only for the /design specimen, where the message is a sample: not read out, tab left alone. */
  announce?: boolean;
  art?: "duck" | "scene";
  /** The browser tab's page name when it should differ from the heading ("Sign in"). */
  tabTitle?: string;
}) {
  useDocumentTitle(announce ? documentTitle(tabTitle ?? title) : undefined);
  return (
    <div className="page-state" data-art={art}>
      <header className="page-state-head">
        <BrandLockup tone="white" />
      </header>
      <div className="page-state-body">
        <div className="page-state-text" role={announce ? "alert" : undefined}>
          <h1>{title}</h1>
          <p>{children}</p>
          {action ? <div className="page-state-action">{action}</div> : null}
        </div>
        {art === "scene" ? (
          <div className="page-state-art page-state-scene">
            <DuckScene />
          </div>
        ) : (
          <div className="page-state-art">
            <DuckArt width={240} />
          </div>
        )}
      </div>
    </div>
  );
}

/** Short wait on the same blue field (loading /me, finishing sign-in, opening sign-in, signing out). */
export function PageLoading({ children }: { children: ReactNode }) {
  useDocumentTitle(APP_NAME);
  return (
    <div className="page-loading" role="status">
      <BrandMark tone="white" />
      <p>{children}</p>
    </div>
  );
}
