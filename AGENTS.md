# AGENTS.md

Guidance for anyone changing Blueprint Mail, people and coding agents alike. `README.md` covers setup, environment variables and deployment; this file covers how to change the code without breaking what it guarantees.

## Checks

Run these before opening a pull request. The deploy workflow runs the same ones, except `npm run e2e`.

| Command | What it checks |
| --- | --- |
| `npm run typecheck` | Strict TypeScript for `src/`, `e2e/` and the configs |
| `npm run lint` | Oxlint (`.oxlintrc.json`), warnings are errors. Every inline `oxlint-disable-next-line` needs a `-- reason`. |
| `npm test` | Unit and component tests (Vitest, happy-dom, Testing Library). Fixtures and `renderWithClient` are in `src/test/`. |
| `npm run e2e` | Playwright against the real local mail API. It starts its own API (in-memory store, port 8795) and app (port 5185). A test fails on any console error or warning unless it calls `allowConsole`. |
| `npm run api-types:check` | `src/api/types.ts` and `src/features/thread/attributions.ts` match their backend files |
| `npm run notices:check` | `public/THIRD_PARTY_NOTICES.txt` matches `package-lock.json` |
| `npm run build` | Typecheck of `src/`, notices check, `vite build`, then `scripts/check-dist.mjs` on `dist/` |

## Local development

- The local mail API comes from [`blueprint_infra_cdk`](https://github.com/stevensblueprint/blueprint_infra_cdk), `lambda/mail-function`, checked out next to this repo. `npm run dev` there serves it on 127.0.0.1:8787 with fictional seeded mail, reseeded on every start. Sends are written to a local outbox, never delivered.
- `VITE_LOCAL_DEV_USER=alice npm run dev` here serves the app on 127.0.0.1:5178 and proxies `/api`. Seeded users: `alice`, `bob`, `dana`, and `erin`, who has no access, for the 403 page.
- `/?stress=<scenario>` in the dev server swaps the API for worst-case data (`src/dev/stress.ts`). `/harness-compose.html` mounts the composers and settings without the app shell. `/design` shows every component.
- Install Playwright's browser once with `npx playwright install chromium`. Don't install Playwright globally.
- Use the local API and fictional fixtures for development and tests. The deploy workflow is for authorized maintainers.

## Requirements

### Security and privacy

- Email HTML renders only inside `MessageBody`'s iframe. Its `sandbox` attribute (`MessageBody.tsx`) and CSP (`frameDocument` in `body.ts`) keep scripts, forms and remote loads out. The one remote load allowed is images from this app's own `/brand/` folder, so the signature wordmark in mail the E-Board sent shows as recipients see it; the mail service keeps only those and strips every other remote image. Preserve sandboxing and quoted-history behavior when changing message rendering.
- The local dev sign-in works only on the development server: `readAuthConfig` takes `import.meta.env.DEV`, and a production build ignores `VITE_LOCAL_DEV_USER`. Keep that gate.
- Dev-only code (`src/dev/`, `src/features/compose/harness/`, `harness-compose.html`) stays out of production builds. Load it behind `import.meta.env.DEV` or from a dev-only entry. `scripts/check-dist.mjs` fails the build if it leaks into `dist/`.
- Fixtures, seeds and examples use fictional people and `example.org` or `example.com` addresses.
- Never log message bodies, addresses or tokens.

### Data

- Server state goes through TanStack Query only (`src/api/queries.ts`). Writes update the cache through `src/api/cache.ts`, which keeps each query's fetch time and invalidation. Don't add a second fetching path.
- Mail is never written to IndexedDB or `localStorage`. `localStorage` holds preferences and drafts only; wrap every access, because the app must work without it.
- `src/api/types.ts` is a byte-for-byte copy of the backend's `src/api-types.ts`, and `src/features/thread/attributions.ts` of its `src/mime/attributions.ts` (the reply attribution patterns the list excerpt and quote folding both use). Change the backend file, then run `npm run api-types:sync`. Never edit a copy by hand.

### Behavior the tests pin

- Mailboxes that aren't `active` show their connection state, never an empty inbox.
- Status changes send `expectedVersion`, show at once, and roll back on a 409 or error. The rollback touches only that conversation, and only while it still holds the change it made. A 409 shows who changed it (`ApiFailure.current` and the refreshed history) and refreshes.
- Replies send `expectedLatestMessageId`, the newest message shown. A 409 with `current` shows the new message above the composer, keeps the draft, and offers to read it or send anyway with the same request key. This catches a stale view; it doesn't stop two simultaneous replies.
- A send reuses its request key while the payload is unchanged, so a retry after an accepted or uncertain send returns the existing attempt. The draft is stored with that key before the request goes, so reopening it after a close or reload can't send a second copy. Sending while offline fails at once with the draft kept; nothing is queued.
- Every way to send (Send, the shortcut, Try again, Send anyway) sends the draft as it is now, through the same fill-in check. While a file is still being read, Send is disabled and says "Adding attachment…", so an email never goes out without a file the member attached. While a send is in flight the recipients, subject, text and formatting toolbar are read-only (toolbar commands change the document even when it isn't editable). Edits made while a send is unconfirmed stay as a new draft with a new key when it turns out sent.
- Send and resolve resolves with the version the send returned, and only while the send's answer shows an outbound message last. A newer inbound message (one that landed during the send, or before a lost answer was recovered by polling or a same-key retry) keeps the status. On a 409 it re-reads the conversation and tries once more only if the reply is still the last thing that happened. Either way a kept status says "Sent. A new message arrived, so it stays in Needs response."
- Template fill-ins (`[organization]`, `[link]` and so on) become chips in the editor and the subject, matched however the text is split by formatting. Brackets the member types are text and never block.
  - On a desktop their suggestions open in a small popover right above the chip, never over the chip itself. They open below it only when there's no room above: in the composer, or in the window for a reply box, which is short and at the bottom. A chip scrolled out of the text takes them with it.
  - On a phone they sit in a strip at the bottom of the composer, or above the keyboard, and never cover Send or the toolbar. Above the keyboard the strip never covers the chip either: the text keeps room the strip's size at its end and moves the chip above it, without animation.
  - The chip's input keeps one place in the React tree in every layout, so the keyboard opening or closing never drops its focus or text.
  - A chip with typed text counts as filled in when it loses focus, so a click on Send sends it. A ticked "Save as my booking link" is then saved only once that click has landed, and never when the click discarded or closed the draft (`e2e/12-booking-link.spec.ts`). A link that isn't usable (`http://`) stays a chip and shows why.
  - Send refuses while any chip is left: it says how many beside Send, in red, and focuses the first. At send time any of the template's placeholders left as plain text becomes a chip again, and `bodyForSend` throws on a chip, so one never reaches the server.
- No modals: nothing dims or blurs the app except the phone New email sheet. Phone Details is a full-screen page with a Back button (and Escape). Deleting a template or signature asks inside its row.
- New email opens in the reading pane on a desktop, with nothing dimmed; opening a conversation closes it and keeps its draft. Phones get a bottom sheet that leaves a band of the blurred app above it, the only blur in the app. It slides down on every way of closing, and dragging its header down closes it.
- The reply box grows up to 70% of the pane; past that only its text scrolls, so its top edge, To and From, the toolbar and Send stay where they are.
- Motion: every duration comes from `--bp-fast`, `--bp-base` or `--bp-slow` (tokens.css), which are 0ms under reduced motion; script-driven motion reads them through `src/lib/motion.ts`. Nothing animates on keyboard moves (list keys, typing, Tab or Enter between fill-ins): suggestions for the next chip swap in place. Opening them with a click scales them in briefly from the chip. A row leaving the list fades as a copy outside the accessibility tree while the rows below slide up; the data and focus are already final. `e2e/08-motion.spec.ts` pins these.
- Long conversations: the conversation response holds only the newest messages that fit (`olderMessagesCursor` says more exist). "Load older messages" adds a page above them and keeps the message the reader was looking at in place (`ScrollAnchor` in `src/features/thread/older.ts`); once the first message is shown it says "Start of the conversation". Loaded pages live under `keys.older`, apart from the conversation, so polls, sends and status changes keep them, and a gap left by new messages is filled at once (`src/api/older.ts`).
- A message over 1 MB arrives `truncated`: its text shows with "This message is too long to show in full." and Download original, which asks for a new five-minute link on every click. The file downloads in the app's own tab (`downloadHere` in `src/lib/download.ts`): the link is signed with `Content-Disposition: attachment`, so following it saves the file and leaves the app as it was, no new tab opens (Safari blocks one opened after the link arrives), and the link is followed with `no-referrer`. `e2e/10-long.spec.ts` pins these, with seeds in `e2e/seeds.ts`.
- Quoted history folds behind “Show quoted text”: the API marks it `data-quoted="true"` (a quote) or `"rest"` (Outlook’s From/Sent block, which starts history that runs to the end). A forwarded message shows in place, and a body never folds down to nothing (`body.ts`, `body.test.ts`). `e2e/13-inbound-shapes.spec.ts` pins how each shape of incoming mail reads, with shapes from the local API’s `/api/local-dev/inbound-shape`.
- Keyboard shortcut labels come from `src/lib/platform.ts`: symbols on Apple devices, "Ctrl+Enter" elsewhere, and `aria-keyshortcuts` on the control.

- Move to Trash takes a conversation out of every view except Trash; it stays open with a notice naming the day it's deleted for good, and Restore beside it, and focus moves to whichever button undoes the action. Both send `expectedVersion`; a 409 says whether someone else already did it or that the conversation changed. A cached row shows only where it now belongs (`flattenPages`) and a trashed one counts nowhere (`tally`), before the lists refetch. On a desktop Trash is a sidebar place (for every mailbox in the list-style sidebar) without the inbox tabs; a phone has it as the last tab. New inbound mail or a reply brings a trashed conversation back (the mail service does this).

### Known limitations

- Closing New email during an in-flight send and reopening it at once gives an editable composer, and its first autosave can restore the sent text as a draft. The server's request-key idempotency still stops a duplicate or changed send (review R2-06).

### Styling

- `src/design/tokens.css` is the source of truth: every color, space, radius, type size and shadow is a `--bp-*` token. No raw hex elsewhere, except the iframe document and the `index.html` theme color.
- Use the `bp-` components from `@/design` (classes in `components.css`) first. Shared fixes go there, not in a feature's CSS.
- Tailwind v4 (`src/design/tailwind.css`) is for layout glue only: flex, grid, gaps, widths, responsive switches. Its theme maps onto the `--bp-*` tokens (`bg-surface`, `text-ink-2`, `border-line`, `gap-2`, `rounded-md`, `md:` at 760px). No arbitrary values, hex or default palette.
- There is no preflight: `base.css` (in `@layer base`) is the reset. `components.css` is unlayered, so it wins over utilities on the same element; don't fight it with `!`.
- Feature CSS (`app.css`, `inbox.css`, `compose.css`, `settings.css`, `thread.css`) stays plain CSS on tokens.

### Copy and accessibility

- Read `docs/voice.md` before adding or changing any visible or screen-reader text. In short: sentence case, contractions, curly quotes and apostrophes, no em dashes, no arrows in button labels, no ALL CAPS.
- Type: Inter only, nothing under 13px, tabular numerals for counts and times.
- WCAG 2.2 AA: visible focus, keyboard access, accessible names, and status never shown by color alone. Use Radix for menus, popovers and tooltips; confirm in place with `InlineConfirm`, not a dialog.

### Licences and assets

- After adding, removing or upgrading a dependency, run `npm run notices` and commit the updated `public/THIRD_PARTY_NOTICES.txt`. The build fails when a bundled package has no entry.
- Brand artwork isn't MIT-licensed. Read `ASSETS.md` before adding or changing anything in `src/assets/brand/`, `src/design/mascots/` or the icons in `public/`.
