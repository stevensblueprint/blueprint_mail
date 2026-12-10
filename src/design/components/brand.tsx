import { brandAssets, type Raster } from "@/assets/brand";
import { Byte } from "../mascots/Byte";
import "../mascots/mascots.css";

export { DuckScene } from "../mascots/DuckScene";

/**
 * Blueprint brand pieces. File references live in src/assets/brand.ts.
 * The lockup is the club's own "blueprint" wordmark, a rule, then "Mail" set in Inter.
 * Byte (the blue blob) belongs to empty states; the duck to full-page states (it walks its island on
 * sign-in, and stands still on no access and errors). Both move (src/design/mascots/), and stand still
 * when the system asks for reduced motion.
 */

function Img({ r, className, alt }: { r: Raster; className: string; alt: string }) {
  return <img className={className} src={r.src} srcSet={r.srcSet} width={r.width} height={r.height} alt={alt} draggable={false} />;
}

/** The mark alone: blue (26px) on light grounds, white (32px) on the blue field. */
export function BrandMark({ tone = "blue", label }: { tone?: "blue" | "white"; label?: string }) {
  return <Img r={brandAssets.mark[tone]} className="bp-brand-mark" alt={label ?? ""} />;
}

/**
 * The wordmark (dark in the sidebar, white on the blue field) with "Mail" after a rule.
 * Reads as "Blueprint Mail" to screen readers. Sizes are fixed so the files are never scaled.
 */
export function BrandLockup({ tone = "dark" }: { tone?: "dark" | "white" }) {
  return (
    <span className="bp-lockup" data-tone={tone}>
      <Img r={brandAssets.wordmark[tone]} className="bp-lockup-mark" alt="Blueprint" />
      <span className="bp-lockup-rule" aria-hidden="true" />
      <span className="bp-lockup-name">Mail</span>
    </span>
  );
}

/**
 * Byte, for empty states: floats, its tail ripples, the droplet drifts, it blinks. Decorative: the
 * heading beside it says what is going on. `size` is the width in px; the height is 307/240 of it.
 */
export function ByteArt({ size = 88 }: { size?: number }) {
  return <Byte size={size} />;
}

/** The Blueprint duck standing still, for full-page states that report a problem. Decorative. */
export function DuckArt({ width = 176 }: { width?: number }) {
  const { src, ratio } = brandAssets.duck;
  return <img className="bp-art" data-art="duck" src={src} width={width} height={Math.round(width * ratio)} alt="" draggable={false} />;
}
