# Brand assets

The MIT licence in [LICENSE](LICENSE) covers this repository's code. It doesn't cover the artwork below, even where the artwork is stored as source code, such as SVG path data.

## Blueprint's shared marks

The Blueprint logo mark and the "blueprint" wordmark are shared across Blueprint chapters. The Stevens Blueprint chapter uses them here; it doesn't own them. They're not covered by the MIT licence.

- `src/assets/brand/mark-blue.png`, `mark-white.png` and their `@2x` and `@3x` exports
- `src/assets/brand/wordmark-dark.png`, `wordmark-white.png` and their `@2x` and `@3x` exports
- `public/brand/wordmark-blue.png` and its `@2x` and `@3x` exports. Signatures made in Mail link to `brand/wordmark-blue@3x.png` on the live site, so emails already sent depend on that path. Keep the file there.

## Stevens Blueprint artwork

© 2026 Stevens Blueprint. All rights reserved. Not covered by the MIT licence.

- Byte, including its SVG drawing: the path data and layer geometry in `src/design/mascots/Byte.tsx`
- The voxel duck, `src/assets/brand/duck.webp`, and its edited walking sprite, `src/assets/brand/duck-walk.webp`
- The sign-in island scene drawn in `src/design/mascots/DuckScene.tsx`
- The favicons and app icon made from the mark: `public/favicon-32.png`, `public/favicon-64.png` and `public/apple-touch-icon.png`. The mark they show remains Blueprint's shared mark.

## Reusing this code

If you reuse or fork this code, replace these files with your own artwork. The app finds the mark, wordmark and duck through `src/assets/brand.ts`, the favicons through `index.html`, and the signature wordmark through `src/features/profile/signature.ts`.

Third-party software and the Inter typeface have their own licences, listed in `public/THIRD_PARTY_NOTICES.txt` and `public/fonts/OFL.txt`.
