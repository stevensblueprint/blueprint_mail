import type { CSSProperties, ReactNode } from "react";

/**
 * Byte, the blue blob, drawn as SVG so its parts can move: the body, the tail that curls up from
 * its head (the wisp), the detached droplet, two eyes and the mouth. Byte is Stevens Blueprint art
 * and is not covered by the MIT licence; see ASSETS.md.
 *
 * The coordinates are pixels of the source artwork. The view box follows the source crop
 * (240:307), so the animated mascot keeps its layout dimensions.
 *
 * Every moving part is its own HTML layer and moves only by transform (mascots.css), so the
 * browser paints the drawing once and the compositor does the rest. The tail is cut into slices
 * at two horizontal seams; each slice skews about its seam, which keeps the seam edges joined.
 */

const VB = { x: 41, y: 34, w: 357, h: 456.66 };
const BOTTOM = VB.y + VB.h;
/** Where the tail meets the head (the narrow waist), and where the top curl starts. */
const WAIST = 250;
const CURL = 160;
/** Each lower slice reaches this far under the one above it, so the cut never shows. */
const TUCK = 3;

const BLUE = "#208bfe";
const WHITE = "#ffffff";

const BODY =
  "M292.5 72C285.4 73.1 278.2 76.1 271.9 79.6C265.7 83.2 258.4 87.7 254.9 93.5C251.4 99.3 251.1 107.4 250.9 114.5C250.7 121.7 255.2 129.7 253.7 136.3C252.1 142.9 246.9 149.6 241.6 154.2C236.3 158.8 228.8 161.5 221.9 164C215.1 166.5 207.5 167.1 200.5 169.1C193.4 171.1 186 172.5 179.5 175.8C173 179 166.5 183.3 161.6 188.5C156.7 193.7 152.2 200.3 150.1 207.1C148 213.8 147.4 222 149 228.8C150.5 235.6 155.1 242.2 159.3 248C163.6 253.9 170.2 258.2 174.5 264C178.9 269.7 184.5 276 185.4 282.7C186.3 289.3 182.8 297.1 180 303.8C177.3 310.5 172.5 316.5 168.9 322.9C165.2 329.2 161.4 335.5 158.3 342.2C155.1 348.8 152.1 355.7 150.1 362.7C148.2 369.7 147.4 377.2 146.6 384.5C145.8 391.8 145.2 399.2 145.5 406.5C145.8 413.8 146.1 421.5 148.4 428.3C150.7 435 154.9 441.4 159.4 447.1C163.9 452.7 169.5 457.9 175.3 462.3C181.2 466.6 187.7 470.5 194.5 473.1C201.3 475.7 208.8 476.9 216 478C223.3 479.1 230.7 479.6 238 479.8C245.3 480.1 252.6 479.8 259.9 479.5C267.2 479.2 274.6 478.9 281.9 477.8C289.1 476.7 296.3 474.9 303.4 472.9C310.4 470.9 317.6 468.9 324.2 465.9C330.9 462.9 337.4 459.2 343.3 454.9C349.2 450.6 354.8 445.6 359.7 440.2C364.7 434.8 369.2 428.9 373.1 422.7C376.9 416.4 380.3 409.7 382.7 402.9C385.1 396 386.7 388.6 387.4 381.4C388.1 374.1 387.8 366.6 387.1 359.3C386.3 352 384.6 344.8 382.7 337.7C380.7 330.6 378.8 323.3 375.3 317C371.8 310.6 366.9 304.8 361.7 299.7C356.5 294.6 350.3 290.3 344 286.6C337.7 282.9 330.7 280.3 324 277.3C317.3 274.3 310.5 271.4 303.8 268.4C297.1 265.4 290 262.9 283.7 259.3C277.3 255.7 268.9 252.2 265.6 246.8C262.2 241.4 261.1 232.5 263.7 226.9C266.2 221.3 274.7 217.3 280.7 213.1C286.7 209 293.5 205.9 299.8 202.1C306.1 198.3 312.3 194.4 318.4 190.3C324.5 186.3 330.8 182.3 336.4 177.6C342 172.8 348 167.9 351.9 161.9C355.8 155.9 358.7 148.6 359.7 141.6C360.7 134.5 359.7 126.8 357.9 119.8C356.1 112.8 353 105.7 348.9 99.7C344.9 93.8 339.2 88.5 333.4 84.1C327.6 79.7 321.1 75.2 314.3 73.2C307.5 71.2 299.6 70.9 292.5 72Z";
const DROP =
  "M179.5 43.9C174.6 44.6 169.6 47.5 165.5 50.5C161.5 53.5 157.7 57.6 155.1 61.9C152.4 66.2 150.6 71.4 149.7 76.4C148.7 81.5 148.6 87.1 149.5 92C150.5 97 152.2 102.8 155.5 106.2C158.8 109.6 164.5 112.2 169.3 112.5C174 112.8 179.5 110.2 184 107.9C188.5 105.6 192.8 102.2 196.4 98.6C200 94.9 203.3 90.6 205.5 86C207.7 81.4 209.4 76 209.5 71.1C209.6 66.1 208.7 60.2 206.2 56C203.8 51.9 199.2 48 194.7 46C190.3 44 184.4 43.1 179.5 43.9Z";
const EYE_L =
  "M219.5 318.9C215.5 319.9 211.9 323.6 208.6 326.4C205.2 329.3 202.2 332.7 199.4 336.1C196.6 339.6 194 343.2 191.8 347.1C189.6 350.9 187.7 355 186.3 359.2C184.8 363.4 183.7 367.8 183.2 372.1C182.8 376.5 182.6 381.1 183.6 385.3C184.5 389.5 186.3 394.1 188.9 397.4C191.5 400.8 195.4 403.7 199.3 405.6C203.2 407.4 207.9 408.4 212.3 408.5C216.6 408.6 221.2 407.8 225.4 406.4C229.5 405 233.7 402.8 237.1 400.1C240.5 397.4 243.2 393.7 245.7 390.1C248.2 386.5 250.5 382.5 252 378.4C253.6 374.3 254.7 369.8 255.2 365.4C255.6 361 255.5 356.5 254.8 352.2C254 347.8 252.6 343.4 250.7 339.5C248.7 335.5 246.2 331.7 243.1 328.5C240.1 325.4 236.3 322.3 232.4 320.7C228.4 319.1 223.5 318 219.5 318.9Z";
const EYE_R =
  "M302.5 310.9C298.6 312 294.6 314.9 292 318.1C289.3 321.2 287.5 325.6 286.6 329.6C285.7 333.7 286.3 338.3 286.5 342.5C286.7 346.8 287.1 351.1 288 355.2C289 359.3 290.5 363.5 292.4 367.3C294.3 371.1 296.9 374.6 299.5 378C302.1 381.3 305 384.6 308.2 387.4C311.5 390.2 314.9 393.2 318.7 394.8C322.6 396.3 327.2 397.1 331.2 396.7C335.3 396.3 339.8 394.6 343.2 392.3C346.6 389.9 349.6 386.3 351.6 382.7C353.6 379 354.9 374.6 355.4 370.4C355.8 366.2 355.1 361.8 354.4 357.6C353.7 353.4 352.7 349.2 351.3 345.2C349.8 341.2 348.1 337.1 345.8 333.6C343.4 330 340.6 326.7 337.5 323.8C334.4 321 330.8 318.3 327.1 316.2C323.4 314.2 319.4 312.2 315.3 311.3C311.2 310.4 306.4 309.8 302.5 310.9Z";
const MOUTH =
  "M264.5 417.8C262.5 418 260.1 418.5 258.7 419.7C257.4 420.9 256.9 423.2 256.5 425.2C256.1 427.1 256.3 429.3 256.5 431.3C256.7 433.3 257.1 435.3 257.7 437.2C258.4 439.1 259.4 441 260.4 442.7C261.4 444.5 262.5 446.3 264 447.7C265.4 449.1 267.1 450.2 268.9 451C270.7 451.8 272.8 452.3 274.8 452.5C276.8 452.7 279 452.6 280.8 452C282.7 451.4 284.6 450.2 286.1 448.9C287.6 447.6 288.7 445.8 289.9 444.1C291 442.5 292.1 440.7 293 438.9C294 437.1 294.9 435.3 295.8 433.4C296.7 431.6 297.9 429.9 298.5 428C299.1 426.1 300 423.6 299.3 422C298.7 420.5 296.5 419.1 294.7 418.7C293 418.2 290.8 419.4 288.7 419.5C286.7 419.6 284.6 419.7 282.6 419.5C280.6 419.3 278.6 418.8 276.6 418.6C274.6 418.4 272.5 418.6 270.5 418.5C268.5 418.4 266.5 417.6 264.5 417.8Z";

/** Eye centres, the points each eye closes towards when it blinks. */
const EYE_L_AT = { x: 219, y: 363.5 };
const EYE_R_AT = { x: 321, y: 354 };

const px = (x: number) => `${(((x - VB.x) / VB.w) * 100).toFixed(3)}%`;
const py = (y: number) => `${(((y - VB.y) / VB.h) * 100).toFixed(3)}%`;
const ph = (h: number) => `${((h / VB.h) * 100).toFixed(3)}%`;

/** A horizontal band of the drawing from y0 to y1, placed where it sits in the box. */
function Band({ y0, y1, className, children }: { y0: number; y1: number; className?: string; children: ReactNode }) {
  return (
    <svg
      className={className ? `bp-byte-layer ${className}` : "bp-byte-layer"}
      style={{ top: py(y0), height: ph(y1 - y0) }}
      viewBox={`${VB.x} ${y0} ${VB.w} ${y1 - y0}`}
      preserveAspectRatio="none"
      focusable="false"
    >
      {children}
    </svg>
  );
}

function Whole({ className, style, children }: { className: string; style?: CSSProperties; children: ReactNode }) {
  return (
    <svg className={`bp-byte-layer ${className}`} style={style} viewBox={`${VB.x} ${VB.y} ${VB.w} ${VB.h}`} focusable="false">
      {children}
    </svg>
  );
}

/** Byte for empty states. Decorative: the heading beside it says what is going on. `size` is the box width in px. */
export function Byte({ size = 88 }: { size?: number }) {
  return (
    <span className="bp-art bp-byte" data-art="byte" style={{ width: size }} aria-hidden="true">
      <span className="bp-byte-float">
        <Band y0={WAIST - TUCK} y1={BOTTOM}>
          <path fill={BLUE} d={BODY} />
          <path fill={WHITE} d={MOUTH} />
        </Band>
        <span className="bp-byte-tail" style={{ transformOrigin: `50% ${py(WAIST)}` }}>
          <Band y0={CURL - TUCK} y1={WAIST}>
            <path fill={BLUE} d={BODY} />
          </Band>
          <span className="bp-byte-curl" style={{ transformOrigin: `50% ${py(CURL)}` }}>
            <Band y0={VB.y} y1={CURL}>
              <path fill={BLUE} d={BODY} />
            </Band>
          </span>
        </span>
        <span className="bp-byte-drift">
          <Whole className="bp-byte-drop">
            <path fill={BLUE} d={DROP} />
          </Whole>
        </span>
        <Whole className="bp-byte-eye" style={{ transformOrigin: `${px(EYE_L_AT.x)} ${py(EYE_L_AT.y)}` }}>
          <path fill={WHITE} d={EYE_L} />
        </Whole>
        <Whole className="bp-byte-eye" style={{ transformOrigin: `${px(EYE_R_AT.x)} ${py(EYE_R_AT.y)}` }}>
          <path fill={WHITE} d={EYE_R} />
        </Whole>
      </span>
    </span>
  );
}
