/**
 * Every brand file the app shows, in one place. Favicons live in public/ and are linked from
 * index.html. Rights and licensing for all of these are in ASSETS.md; none is under the MIT licence.
 *
 *  - mark, wordmark: Blueprint's shared logo mark and "blueprint" wordmark, used by the Stevens
 *    chapter. Each PNG is exported at the exact size it is shown, at 1x, 2x and 3x, so the browser
 *    never scales it. Re-export from the source artwork rather than resizing in CSS.
 *  - The wordmark exports are scaled so its x-height is a whole number of CSS px (10 dark, 13 white)
 *    and the baseline and x-height top land on whole device pixels at every density. Keep the
 *    numbers below in sync with the exports; the lockup CSS uses them.
 *  - duck: the voxel duck, Stevens Blueprint art. duckWalk is the same art with its drop shadow
 *    removed, for the walking sign-in scene, which draws its own shadow.
 *  - Byte is drawn in SVG (src/design/mascots/Byte.tsx), so it has no file here.
 */
import duckUrl from "./brand/duck.webp";
import duckWalkUrl from "./brand/duck-walk.webp";
import markBlue1 from "./brand/mark-blue.png";
import markBlue2 from "./brand/mark-blue@2x.png";
import markBlue3 from "./brand/mark-blue@3x.png";
import markWhite1 from "./brand/mark-white.png";
import markWhite2 from "./brand/mark-white@2x.png";
import markWhite3 from "./brand/mark-white@3x.png";
import wordmarkDark1 from "./brand/wordmark-dark.png";
import wordmarkDark2 from "./brand/wordmark-dark@2x.png";
import wordmarkDark3 from "./brand/wordmark-dark@3x.png";
import wordmarkWhite1 from "./brand/wordmark-white.png";
import wordmarkWhite2 from "./brand/wordmark-white@2x.png";
import wordmarkWhite3 from "./brand/wordmark-white@3x.png";

export interface Raster {
  src: string;
  srcSet: string;
  /** CSS px; the files are exactly this at 1x and twice and three times it at 2x and 3x. */
  width: number;
  height: number;
}

function raster(width: number, height: number, x1: string, x2: string, x3: string): Raster {
  return { src: x1, srcSet: `${x1} 1x, ${x2} 2x, ${x3} 3x`, width, height };
}

export const brandAssets = {
  mark: {
    blue: raster(26, 26, markBlue1, markBlue2, markBlue3),
    white: raster(32, 32, markWhite1, markWhite2, markWhite3),
  },
  /**
   * The wordmark box is the ink plus under 1px of transparent edge. `baseline` and `xHeight` are
   * CSS px from the box top; `inkRight` is where the "t" ends. The lockup CSS uses these numbers.
   */
  wordmark: {
    dark: { ...raster(109, 22, wordmarkDark1, wordmarkDark2, wordmarkDark3), baseline: 17, xHeight: 10, inkRight: 108.78 },
    white: { ...raster(142, 29, wordmarkWhite1, wordmarkWhite2, wordmarkWhite3), baseline: 22, xHeight: 13, inkRight: 141.32 },
  },
  duck: { src: duckUrl, ratio: 338 / 374 },
  duckWalk: { src: duckWalkUrl, ratio: 282 / 270 },
} as const;
