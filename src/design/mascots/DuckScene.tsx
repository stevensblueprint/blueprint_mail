import { brandAssets } from "@/assets/brand";

/**
 * The sign-in scene: a small floating voxel island on the blue field, a mailbox with its flag up at
 * one end, two flowers at the other, and the Blueprint duck walking between them (mascots.css).
 * Decorative; the page's heading says what is going on.
 *
 * Drawn in the duck's own look: flat voxel faces seen a little from above and from the right (the
 * duck shows its right side and a sliver of top), tops lightest, right faces darkest, a faint
 * pixel speckle like the duck's texture. Colours are the duck's (white, beak orange, eye ink),
 * sampled from the duck artwork (src/assets/brand/duck.webp), and the brand blues for the island.
 *
 * Units: the viewBox is 440 x 200. The island's top face runs y 144 to 150; the duck stands at y 147.
 */

const W = 440;
const H = 200;
/** Oblique depth: each unit of depth moves a back edge 0.6 right and 0.36 up. */
const DX = 0.6;
const DY = 0.36;

const C = {
  grassTop: "#cfe6ff",
  grass: "#95c9ff",
  grassSide: "#7db7f0",
  soil: "#2f86da",
  soilSide: "#2672c0",
  under1: "#1f70c2",
  under1Side: "#1a62ad",
  under2: "#165ea9",
  under2Side: "#12519a",
  white: "#dbdbdc",
  whiteTop: "#ededed",
  whiteSide: "#c6c6c8",
  paper: "#ffffff",
  ink: "#3f4254",
  beak: "#e7a885",
  beakTop: "#efbb9d",
  beakSide: "#d4926e",
} as const;

type Faces = { front: string; top?: string; side?: string };

/** A voxel box: the front rectangle at (x, y, w, h), its top and right faces drawn back by `d`. */
function box(key: string, x: number, y: number, w: number, h: number, d: number, f: Faces) {
  const dx = d * DX;
  const dy = d * DY;
  return (
    <g key={key}>
      {f.side ? <polygon fill={f.side} points={`${x + w},${y} ${x + w + dx},${y - dy} ${x + w + dx},${y + h - dy} ${x + w},${y + h}`} /> : null}
      {f.top ? <polygon fill={f.top} points={`${x},${y} ${x + w},${y} ${x + w + dx},${y - dy} ${x + dx},${y - dy}`} /> : null}
      <rect fill={f.front} x={x} y={y} width={w} height={h} />
    </g>
  );
}

/** Deterministic speckle (a few 4-unit squares a shade lighter or darker), like the duck's texture. */
function speckle(key: string, x: number, y: number, w: number, h: number, count: number, seed: number) {
  let s = seed;
  const rnd = () => {
    s = (s * 1103515245 + 12345) % 2147483648;
    return s / 2147483648;
  };
  const out = [];
  for (let i = 0; i < count; i++) {
    const sx = x + Math.floor(rnd() * (w / 4)) * 4;
    const sy = y + Math.floor(rnd() * (h / 4)) * 4;
    const light = rnd() < 0.5;
    out.push(
      <rect key={`${key}${i}`} x={sx} y={sy} width={4} height={4} fill={light ? "#ffffff" : "#000000"} fillOpacity={light ? 0.07 : 0.06} />,
    );
  }
  return <g key={key}>{out}</g>;
}

/** A flower centred on x: a stem, a leaf, an orange centre and three white petals, its top at `top`. */
function flower(key: string, x: number, top: number) {
  const ground = 147;
  return (
    <g key={key}>
      {box(`${key}s`, x - 2, top + 10, 4, ground - top - 10, 3, { front: C.grass, side: C.grassSide })}
      {box(`${key}l`, x + 2, top + 22, 7, 5, 3, { front: C.grass, top: C.grassTop, side: C.grassSide })}
      {box(`${key}u`, x - 5, top - 10, 10, 10, 5, { front: C.white, top: C.whiteTop, side: C.whiteSide })}
      {box(`${key}a`, x - 15, top, 10, 10, 5, { front: C.white, top: C.whiteTop })}
      {box(`${key}b`, x + 5, top, 10, 10, 5, { front: C.white, top: C.whiteTop, side: C.whiteSide })}
      {box(`${key}c`, x - 5, top, 10, 10, 5, { front: C.beak, side: C.beakSide })}
    </g>
  );
}

function Ground() {
  return (
    <svg className="bp-duck-ground" viewBox={`0 0 ${W} ${H}`} focusable="false">
      {/* The island: two stepped blocks underneath, then the slab with its light grass layer */}
      {box("u2", 116, 186, 200, 10, 10, { front: C.under2, side: C.under2Side })}
      {box("u1", 56, 174, 324, 12, 12, { front: C.under1, side: C.under1Side })}
      {speckle("u1n", 60, 176, 316, 8, 10, 7)}
      {box("soil", 20, 150, 390, 24, 16, { front: C.soil, top: C.grassTop, side: C.soilSide })}
      {box("grass", 20, 150, 390, 6, 16, { front: C.grass, side: C.grassSide })}
      {[44, 96, 148, 212, 268, 332, 384].map((x, i) => (
        <rect key={`drip${x}`} x={x} y={156} width={i % 2 ? 8 : 4} height={4} fill={C.grass} />
      ))}
      {speckle("soiln", 24, 160, 384, 12, 24, 3)}
      {speckle("topn", 36, 144, 368, 4, 9, 11)}

      {/* The mailbox: a post, a white box with a letter in its mouth, the orange flag up */}
      {box("post", 48, 100, 8, 46, 8, { front: C.white, side: C.whiteSide })}
      {box("mbox", 28, 78, 40, 24, 22, { front: C.white, top: C.whiteTop, side: C.whiteSide })}
      {speckle("mboxn", 28, 78, 40, 24, 5, 5)}
      <rect x={33} y={83} width={30} height={9} fill={C.ink} />
      <rect x={38} y={88} width={20} height={13} fill={C.paper} />
      <polyline points="38,88 48,95 58,88" fill="none" stroke={C.whiteSide} strokeWidth={1.5} />
      {box("pole", 74, 62, 2, 30, 2, { front: C.whiteTop, side: C.whiteSide })}
      {box("flag", 76, 62, 12, 8, 3, { front: C.beak, top: C.beakTop, side: C.beakSide })}

      {/* Two flowers at the far end */}
      {flower("f1", 372, 102)}
      {flower("f2", 398, 118)}
    </svg>
  );
}

/** The walking duck on its island. Static (standing mid-island, facing the mailbox) under reduced motion. */
export function DuckScene() {
  const { src, ratio } = brandAssets.duckWalk;
  return (
    <div className="bp-art bp-duck-scene" data-art="duck-scene" aria-hidden="true">
      <Ground />
      <span className="bp-duck-walker">
        <span className="bp-duck-face">
          <span className="bp-duck-shadow" />
          <span className="bp-duck-step">
            <img src={src} width={112} height={Math.round(112 * ratio)} alt="" draggable={false} />
          </span>
        </span>
      </span>
    </div>
  );
}
