import { useEffect, useId, useRef, useState, type ComponentProps, type PointerEvent as ReactPointerEvent, type ReactNode } from "react";
import * as Dialog from "@radix-ui/react-dialog";
import { Mail, X } from "lucide-react";
import type { Me, SendResponse } from "@/api/types";
import { IconButton } from "@/design";
import { Composer } from "./Composer";
import { newDraftKey } from "./drafts";
import { EASE_OUT, motionMs } from "@/lib/motion";
import { PHONE_MAX } from "@/app/hooks";

type HeadDrag = Pick<
  ComponentProps<"div">,
  "onPointerDown" | "onPointerMove" | "onPointerUp" | "onPointerCancel" | "onLostPointerCapture"
>;

/** compose.css turns the dialog into a bottom sheet at this width. */
const SHEET_QUERY = `(max-width: ${PHONE_MAX}px)`;
/** A drag on the sheet's header past this share of its height, or a flick down, closes it. */
const DISMISS_SHARE = 0.3;
const FLICK_PX_PER_MS = 0.5;
const FLICK_IDLE_MS = 80;

/** "pane": in the reading pane, where a reply composer sits. "sheet": a bottom sheet over the blurred app (phones). */
export type NewEmailPlacement = "pane" | "sheet";

/**
 * "New email". On a desktop it takes the reading pane, shaped like the reply box and with nothing
 * dimmed around it; on a phone it is a bottom sheet (ComposeSheet). Mount it to open it.
 * Closing keeps the draft on this device; a confirmed send calls `onSent`, then `onClose`.
 */
export function NewEmailComposer({
  me,
  defaultMailboxId,
  placement = "sheet",
  onSent,
  onClose,
}: {
  me: Me;
  defaultMailboxId?: string;
  placement?: NewEmailPlacement;
  onSent?: (result: SendResponse) => void;
  onClose: () => void;
}) {
  const key = newDraftKey(me.sub);
  const titleId = useId();
  // The control that opened it, so focus can go back there on close.
  const [opener] = useState(() => (document.activeElement instanceof HTMLElement ? document.activeElement : null));

  const card = { me, draftKey: key, defaultMailboxId, onSent };

  if (placement === "pane") {
    const close = () => {
      if (opener?.isConnected) opener.focus();
      onClose();
    };
    return (
      <section className="cmp-pane" aria-labelledby={titleId}>
        <NewEmailCard
          {...card}
          title={
            <h2 id={titleId} className="cmp-dialog-title">
              New email
            </h2>
          }
          close={
            <IconButton label="Close and keep draft" onClick={close}>
              <X />
            </IconButton>
          }
          onDone={close}
        />
      </section>
    );
  }

  return <ComposeSheet card={card} opener={opener} onClose={onClose} />;
}

interface CardProps {
  me: Me;
  draftKey: string;
  defaultMailboxId?: string;
  onSent?: (result: SendResponse) => void;
}

/** The composer with New email's header: its icon, title and close button. */
function NewEmailCard({
  me,
  draftKey,
  defaultMailboxId,
  onSent,
  title,
  close,
  onDone,
  drag,
}: CardProps & { title: ReactNode; close: ReactNode; onDone: () => void; drag?: HeadDrag }) {
  return (
    <Composer
      me={me}
      draftKey={draftKey}
      mode={{ kind: "new", mailboxes: me.mailboxes, defaultMailboxId }}
      autoFocus="to"
      onDiscard={onDone}
      onSent={(result) => {
        onSent?.(result);
        onDone();
      }}
      header={
        // oxlint-disable-next-line jsx-a11y/no-static-element-interactions -- dragging the sheet down is a touch shortcut; the X button, Esc and a tap above the sheet close it too
        <div className="cmp-dialog-head" {...drag}>
          <span className="cmp-dialog-icon" aria-hidden="true">
            <Mail />
          </span>
          {title}
          {close}
        </div>
      }
    />
  );
}

/**
 * New email on a phone: a sheet that rises from the bottom over the app, which stays in view above
 * it, blurred. Closing (the X, Esc, a tap above it, a send, a discard, or dragging its header down)
 * slides it back down, then unmounts it. The header follows the finger while dragged; let go past
 * a third of the way, or with a flick, and it closes, otherwise it settles back. Under reduced
 * motion it opens and closes at once, and a drag still closes it.
 */
function ComposeSheet({
  card,
  opener,
  onClose,
}: {
  card: CardProps;
  opener: HTMLElement | null;
  onClose: () => void;
}) {
  const sheet = useRef<HTMLDivElement>(null);
  const scrim = useRef<HTMLDivElement>(null);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const drag = useRef<{ id: number; y0: number; dy: number; t: number; v: number } | null>(null);
  const anims = useRef<Animation[]>([]);
  const latestClose = useRef(onClose);
  useEffect(() => {
    latestClose.current = onClose;
  });
  useEffect(
    () => () => {
      for (const a of anims.current) a.cancel();
    },
    [],
  );

  /** Where the sheet is now (mid-rise, mid-drag), in px from its resting place. */
  const currentY = (): number => {
    const el = sheet.current;
    if (!el) return 0;
    const m = new DOMMatrixReadOnly(getComputedStyle(el).transform === "none" ? undefined : getComputedStyle(el).transform);
    return m.m42;
  };

  const animate = (el: Element | null, frames: Keyframe[], ms: number): Promise<void> => {
    if (!el || ms <= 0 || typeof el.animate !== "function") return Promise.resolve();
    const a = el.animate(frames, { duration: ms, easing: EASE_OUT, fill: "forwards" });
    anims.current.push(a);
    return a.finished.then(
      () => undefined,
      () => undefined,
    );
  };

  /** Slides the sheet down from wherever it is, then closes. Every way of closing comes here once. */
  const dismiss = () => {
    if (closingRef.current) return;
    closingRef.current = true;
    setClosing(true);
    const el = sheet.current;
    const ms = motionMs("base");
    const asSheet = window.matchMedia?.(SHEET_QUERY).matches ?? false;
    if (!el || ms === 0) {
      latestClose.current();
      return;
    }
    const from = currentY();
    const opacity = scrim.current ? getComputedStyle(scrim.current).opacity : "1";
    // Take over from the rise (or the drag) at the position it has reached.
    for (const a of anims.current) a.cancel();
    anims.current = [];
    el.style.animation = "none";
    el.style.transform = "";
    if (scrim.current) scrim.current.style.animation = "none";
    void animate(scrim.current, [{ opacity }, { opacity: 0 }], ms);
    void animate(
      el,
      asSheet
        ? [{ transform: `translateY(${from}px)` }, { transform: "translateY(100%)" }]
        : [{ opacity: 1 }, { opacity: 0, transform: "translate(-50%, -49%) scale(0.98)" }],
      ms,
    ).then(() => latestClose.current());
  };

  // Dragging the header: track the finger, then close or settle back.
  const onPointerDown = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (closingRef.current || e.button !== 0 || !window.matchMedia?.(SHEET_QUERY).matches) return;
    if ((e.target as HTMLElement).closest("button, input, a")) return;
    const el = sheet.current;
    if (!el) return;
    const from = currentY();
    for (const a of anims.current) a.cancel();
    anims.current = [];
    el.style.animation = "none";
    if (scrim.current) scrim.current.style.animation = "none";
    e.currentTarget.setPointerCapture(e.pointerId);
    drag.current = { id: e.pointerId, y0: e.clientY - from, dy: from, t: e.timeStamp, v: 0 };
    el.style.transform = `translateY(${from}px)`;
  };
  const onPointerMove = (e: ReactPointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    const el = sheet.current;
    if (!d || d.id !== e.pointerId || !el) return;
    const raw = e.clientY - d.y0;
    // Down follows the finger; up gives a little, then stops.
    const dy = raw >= 0 ? raw : -Math.min(12, Math.sqrt(-raw) * 2);
    const dt = Math.max(1, e.timeStamp - d.t);
    d.v = (dy - d.dy) / dt;
    d.dy = dy;
    d.t = e.timeStamp;
    el.style.transform = `translateY(${dy}px)`;
    if (scrim.current) scrim.current.style.opacity = String(1 - Math.min(1, Math.max(0, dy / el.offsetHeight)));
  };
  const endDrag = (e: ReactPointerEvent<HTMLDivElement>, cancelled: boolean) => {
    const d = drag.current;
    const el = sheet.current;
    if (!d || d.id !== e.pointerId || !el) return;
    drag.current = null;
    const far = d.dy > el.offsetHeight * DISMISS_SHARE;
    // A flick is a release while still moving down; a finger that stopped first doesn't fling.
    const moving = e.timeStamp - d.t < FLICK_IDLE_MS;
    const flick = moving && d.v > FLICK_PX_PER_MS && d.dy > 8;
    if (!cancelled && (far || flick)) return dismiss();
    const ms = motionMs("base");
    const opacity = scrim.current?.style.opacity || "1";
    el.style.transform = "";
    if (scrim.current) scrim.current.style.opacity = "";
    void animate(el, [{ transform: `translateY(${d.dy}px)` }, { transform: "translateY(0)" }], ms);
    void animate(scrim.current, [{ opacity }, { opacity: 1 }], ms);
  };

  return (
    <Dialog.Root open onOpenChange={(open) => !open && dismiss()}>
      <Dialog.Portal>
        <Dialog.Overlay ref={scrim} className="cmp-scrim" data-closing={closing ? "" : undefined} />
        <Dialog.Content
          ref={sheet}
          className="cmp-dialog"
          data-closing={closing ? "" : undefined}
          aria-describedby={undefined}
          // Esc in the "Save as template" name closes that row, not the whole email.
          onEscapeKeyDown={(e) => {
            if (e.target instanceof Element && e.target.closest("[data-escape-local]")) e.preventDefault();
          }}
          onCloseAutoFocus={(e) => {
            if (opener?.isConnected) {
              e.preventDefault();
              opener.focus();
            }
          }}
        >
          <NewEmailCard
            {...card}
            title={<Dialog.Title className="cmp-dialog-title">New email</Dialog.Title>}
            close={
              <Dialog.Close asChild>
                <IconButton label="Close and keep draft">
                  <X />
                </IconButton>
              </Dialog.Close>
            }
            onDone={dismiss}
            drag={{
              onPointerDown,
              onPointerMove,
              onPointerUp: (e) => endDrag(e, false),
              onPointerCancel: (e) => endDrag(e, true),
              onLostPointerCapture: (e) => endDrag(e, true),
            }}
          />
        </Dialog.Content>
      </Dialog.Portal>
    </Dialog.Root>
  );
}
