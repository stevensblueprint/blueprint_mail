import { useEffect, useMemo, useRef, useState } from "react";
import { Ellipsis } from "lucide-react";
import type { MessageView } from "@/api/types";
import { Highlight } from "@/design";
import { brandOrigin } from "@/features/profile/signature";
import { frameDocument, prepareHtml, prepareText } from "./body";

/**
 * Renders an email body in a sandboxed frame that grows to its content. `allow-same-origin` lets
 * this component measure the frame's document; without `allow-scripts` the message still can't run
 * code. Links open in a new, unsandboxed tab (`allow-popups-to-escape-sandbox`). Forms stay disabled.
 */
function EmailFrame({ html, title }: { html: string; title: string }) {
  const ref = useRef<HTMLIFrameElement>(null);
  const [height, setHeight] = useState(24);
  const srcDoc = useMemo(() => frameDocument(html, brandOrigin()), [html]);

  useEffect(() => {
    const frame = ref.current;
    if (!frame) return;
    let raf = 0;
    let lastWidth = -1;
    const measure = () => {
      const doc = frame.contentDocument;
      const root = doc?.documentElement;
      if (!root) return;
      // A wide email scrolls sideways inside the frame; leave room for that scrollbar where it takes space.
      const scrollbar = Math.max(0, (frame.contentWindow?.innerHeight ?? 0) - root.clientHeight);
      setHeight(Math.ceil(root.scrollHeight + scrollbar));
    };
    // The content's height changes when the frame's width does (text rewraps). Observe the frame
    // itself, in this document: observing the frame's own body from here makes Chrome report
    // "ResizeObserver loop completed" on every frame. Height changes we make are ignored.
    const observer = new ResizeObserver((entries) => {
      const width = entries[0]?.contentRect.width ?? -1;
      if (width === lastWidth) return;
      lastWidth = width;
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(measure);
    });
    observer.observe(frame);
    // "load" fires after each new srcDoc has loaded, images (data: URLs and the team's wordmark) included.
    frame.addEventListener("load", measure);
    measure();
    return () => {
      frame.removeEventListener("load", measure);
      cancelAnimationFrame(raf);
      observer.disconnect();
    };
  }, []);

  return (
    <iframe
      ref={ref}
      title={title}
      className="mail-frame"
      sandbox="allow-same-origin allow-popups allow-popups-to-escape-sandbox"
      referrerPolicy="no-referrer"
      srcDoc={srcDoc}
      style={{ height }}
    />
  );
}

export function MessageBody({ message, query }: { message: MessageView; query?: string }) {
  const [showQuoted, setShowQuoted] = useState(false);
  const prepared = useMemo(
    () => (message.html ? { kind: "html" as const, ...prepareHtml(message.html, query) } : { kind: "text" as const, ...prepareText(message.text) }),
    [message.html, message.text, query],
  );
  const label = `Message from ${message.from.name ?? message.from.address}`;

  return (
    <div className="mail-body">
      {prepared.kind === "html" ? (
        <EmailFrame html={prepared.main} title={label} />
      ) : (
        <div className="mail-text">
          <Highlight text={prepared.main} query={query} />
        </div>
      )}
      {prepared.quoted ? (
        <>
          <button
            type="button"
            className="mail-quote-toggle"
            aria-expanded={showQuoted}
            onClick={() => setShowQuoted((v) => !v)}
            aria-label={showQuoted ? "Hide quoted text" : "Show quoted text"}
            title={showQuoted ? "Hide quoted text" : "Show quoted text"}
          >
            <Ellipsis size={16} aria-hidden="true" />
          </button>
          {showQuoted ? (
            prepared.kind === "html" ? (
              <EmailFrame html={prepared.quoted} title={`${label}, quoted text`} />
            ) : (
              <div className="mail-text mail-text-quoted">
                <Highlight text={prepared.quoted} query={query} />
              </div>
            )
          ) : null}
        </>
      ) : null}
    </div>
  );
}
