import { Component, type ReactNode } from "react";
import { Button } from "@/design";

/**
 * Catches a lazily loaded part (editor, settings, design page) that failed to load, so one missing
 * chunk shows a notice with Reload instead of blanking the whole app.
 */
export class LoadBoundary extends Component<{ what: string; children: ReactNode }, { failed: boolean; offline: boolean }> {
  override state = { failed: false, offline: false };

  static getDerivedStateFromError(): { failed: boolean; offline: boolean } {
    // Offline is the common cause on a phone; otherwise the chunk is most likely from an older deploy.
    return { failed: true, offline: typeof navigator !== "undefined" && navigator.onLine === false };
  }

  override render() {
    if (!this.state.failed) return this.props.children;
    return (
      <p className="bp-notice" data-tone="danger" role="alert">
        {this.state.offline
          ? `You’re offline, so ${this.props.what} couldn’t load. Reload once you’re back online.`
          : `Couldn’t load ${this.props.what}. Reload to get the latest version.`}
        <Button size="sm" onClick={() => window.location.reload()}>
          Reload
        </Button>
      </p>
    );
  }
}
