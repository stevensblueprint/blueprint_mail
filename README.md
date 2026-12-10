# Blueprint Mail

The shared email client for the Stevens Blueprint E-Board: every mailbox (hello@, npo@, sponsor@, design@ and the accounts still waiting to be connected) in one three-pane inbox, with statuses (Needs response, Waiting, Resolved) the whole board shares. Reply and write new email with signatures and shared templates.

Vite 8, React 19, TypeScript (strict), plain CSS on design tokens with a small Tailwind v4 bridge for layout, Radix (dropdown, popover, tooltip, dialog), TipTap for the editor, Lucide icons and Amplify v6 for Cognito sign-in. Versions are pinned exactly in `package.json`.

The API, the Cognito pool and the hosting live in [`blueprint_infra_cdk`](https://github.com/stevensblueprint/blueprint_infra_cdk) (`lambda/mail-function` and `docs/blueprint_mail.md`).

## Requirements

- Node 22.12 or later. The deploy workflow uses Node 22.
- For local development and the end-to-end tests: a checkout of `blueprint_infra_cdk` next to this repository.
- Java 17, only if you want the backend's DynamoDB Local store. The in-memory store needs nothing extra.

## Set up

Clone both repositories side by side and install each one:

```sh
git clone https://github.com/stevensblueprint/blueprint_mail.git
git clone https://github.com/stevensblueprint/blueprint_infra_cdk.git

cd blueprint_mail && npm ci
cd ../blueprint_infra_cdk/lambda/mail-function && npm ci
```

## Run it locally

Start the local mail API, then the app, in two terminals:

```sh
# In blueprint_infra_cdk/lambda/mail-function: the API on 127.0.0.1:8787.
# Real backend code, fictional seeded mail, reseeded on every start. Sends go to a local outbox.
MAIL_STORE=memory npm run dev

# In blueprint_mail: the app on 127.0.0.1:5178, signed in as a seeded user.
VITE_LOCAL_DEV_USER=alice npm run dev
```

Open http://127.0.0.1:5178. The seeded users are `alice`, `bob` and `dana`, plus `erin`, who has no access and shows the 403 page. To use DynamoDB Local instead of the in-memory store, run `sh scripts/fetch-dynamodb-local.sh` once in `lambda/mail-function` (needs Java 17) and start the API without `MAIL_STORE`.

`VITE_LOCAL_DEV_USER` skips Cognito on the development server only: the app sends `Authorization: Bearer local-dev:<user>`, which only the local API accepts, and never loads Amplify. Production builds ignore it.

To try new inbound mail, or the "Open email" link that the backend puts in its Discord notifications, post to the local API:

```sh
curl -s -X POST http://127.0.0.1:8787/api/local-dev/inbound \
  -H 'Authorization: Bearer local-dev:alice' -H 'content-type: application/json' \
  -d '{"mailboxId":"npo","from":"Rosa Delgado <rosa@example.org>","subject":"Tutor matching site","text":"Hello"}'
# the response includes "sesMessageId"; open /m/npo/ses/<sesMessageId>
```

`POST /api/local-dev/inbound-shape` with `{"mailboxId":"hello","shape":"outlookReply"}` delivers one of the backend's fictional mail shapes instead: replies above quoted history, forwards, invitations, a newsletter, attachments, awkward subjects and non-English mail. The list of shapes is in the backend's `docs/blueprint_mail.md`.

Other pages on the development server:

- `/design` shows the design system and needs no API.
- `/harness-compose.html` mounts the composers and settings without the app shell. It's development-only and never built into `dist/`.
- `/?stress=worst` swaps the API for worst-case data: 60-character unbroken names, long, emoji and right-to-left names and subjects, a 300-message conversation, a 1,400 px HTML newsletter. Other scenarios: `rows1000`, `one`, `empty` (no mailboxes), `offline`, `slow` (3 s), `401mid`, `403`, `500`; `/?stress=off` turns it off. A bar at the bottom switches between them. The data is in `src/dev/stress.ts`, which production builds leave out.

## Tests

```sh
npm test                          # unit and component tests
npx playwright install chromium   # once, for the end-to-end tests
npm run e2e                       # end-to-end tests against the real local API
```

`npm run e2e` starts its own local API (in-memory, port 8795, a fresh temporary data folder) from `../blueprint_infra_cdk/lambda/mail-function` and its own app (port 5185), then runs `e2e/`. If the backend is checked out elsewhere, set `MAIL_FUNCTION_DIR` to its `lambda/mail-function` folder, for the e2e tests and for `npm run api-types:check`. `MAIL_API_TYPES_PATH` points the check at a different `src/api-types.ts`. `E2E_API_PORT` and `E2E_WEB_PORT` move the e2e ports. It never touches port 8787 or the API's default data folder.

## Commands

| Command | What it does |
| --- | --- |
| `npm run dev` | Vite dev server, proxies `/api` to the local mail API |
| `npm run typecheck` | `tsc --noEmit` (strict), for the app and for `e2e/` |
| `npm run lint` | Oxlint: correctness and suspicious rules, React (hooks and compiler checks), jsx-a11y (`.oxlintrc.json`) |
| `npm test` | Unit and component tests (`vitest run`, happy-dom, Testing Library) |
| `npm run e2e` | Playwright, headless, against the local mail API |
| `npm run api-types:check` | Fails if a file copied from the backend differs from it: `src/api/types.ts` (the API contract) or `src/features/thread/attributions.ts` (reply attribution patterns). Without the backend checked out, it compares each file with its recorded hash (`.sha256` beside it). |
| `npm run api-types:sync` | Copies both files from the backend and records their hashes |
| `npm run notices` | Regenerates `public/THIRD_PARTY_NOTICES.txt` from `package-lock.json` |
| `npm run notices:check` | Fails if the notices file is out of date |
| `npm run build` | Typecheck of `src/`, notices check, `vite build` into `dist/`, then `npm run check-dist` |
| `npm run check-dist` | Fails if `dist/` lacks the licence files or contains dev-only code |

`AGENTS.md` lists the conventions and checks for changes.

## Environment

Vite reads the `VITE_*` values when it builds or serves the app. Put local values in `.env.local` (ignored by git) or pass them on the command line. See `.env.example`.

| Variable | Used for | Where it comes from |
| --- | --- | --- |
| `VITE_LOCAL_DEV_USER` | Development server only: sign in to the local API as a seeded user. Production builds ignore it. | You |
| `VITE_COGNITO_USER_POOL_ID` | The shared `blueprint-users` pool | CDK output `MailUserPoolId` |
| `VITE_COGNITO_CLIENT_ID` | The `blueprint-mail-spa` app client | CDK output `MailUserPoolClientId` |
| `VITE_COGNITO_DOMAIN` | Managed login host | CDK output `MailCognitoDomain`, pasted as is (the app drops the `https://`) |
| `PORT`, `MAIL_API_PORT` | Dev server port and the local API port it proxies to (defaults 5178 and 8787). Command line only; `.env.local` doesn't set them. | You |

To run a second copy side by side, start the API on another port (the backend reads `PORT`) and point the app at it. Vite allows one dev server per checkout unless you pass `--bypass-lock`:

```sh
PORT=8788 MAIL_STORE=memory npm run dev                         # in lambda/mail-function
PORT=5179 MAIL_API_PORT=8788 npm run dev -- --bypass-lock       # in blueprint_mail
```

There is no API URL variable: the app always calls `/api` on its own origin (the Vite proxy locally, CloudFront in production).

Without a local user on the development server, and without a valid set of `VITE_COGNITO_*` values, the app shows "Sign-in isn’t set up" and lists what is missing.

## Sign-in

Cognito managed login with the authorization code grant and PKCE, through Amplify v6 (`src/auth/`).

- Opening any page while signed out remembers the path (sessionStorage, falling back to `/`) and goes to managed login. `/callback` finishes sign-in and returns to that path.
- The API gets the ID token. A 401 starts sign-in again; if that happens twice within a minute the app shows a Sign in button instead of looping.
- A 403 means the account is signed in but not in the E-Board mail group (`eboard-mail`). The page says who is signed in, asks them to get added, and offers Sign out.
- Sign out (account menu) ends this browser's session and the managed login session, not other devices, and lands on `/logout`.

The app client must list `https://<mail host>/callback` as a callback URL and `https://<mail host>/logout` as a sign-out URL (for local testing against a real pool, `http://127.0.0.1:5178/callback` and `/logout` too).

## Routes

| Path | Screen |
| --- | --- |
| `/` | All mailboxes |
| `/m/{mailbox}` | One mailbox |
| `/m/{mailbox}/c/{conversation}` | A conversation. `?scope=all` keeps the list on All mailboxes; `?view=` and `?q=` filter the list |
| `/m/{mailbox}/ses/{sesMessageId}` | Discord "Open email" link; resolves to the conversation |
| `/settings` | Redirects to `/settings/signatures` |
| `/settings/signatures`, `/settings/templates`, `/settings/mailboxes` | Settings, inside the app shell |
| `/callback` | Finishes Cognito sign-in |
| `/logout` | Signed out, with a Sign in button |
| `/design` | Design system specimen |

## Deploy

`.github/workflows/deploy.yml` runs on every push to `main` and on manual dispatch. The deploy role trusts only `refs/heads/main`, so a manual run from another branch builds and then fails at the AWS step. Once the repository variables below are set, the next push to `main` deploys.

The workflow runs `npm ci`, typecheck, lint, the API types check, the notices check, tests and `vite build`, then checks `dist/` with `scripts/check-dist.mjs`. It assumes the deploy role through GitHub OIDC, syncs `dist/` to the web bucket with `--delete`, uploads hashed `assets/*` as `public, max-age=31536000, immutable` and `index.html` as `no-cache`, and invalidates CloudFront. CloudFront serves `/index.html` for app routes such as `/callback` and `/m/...`.

Set these under Settings > Secrets and variables > Actions > Variables. None of them is a secret. The values are outputs of the mail stack in `blueprint_infra_cdk`; its `docs/blueprint_mail.md` describes the stack.

| Variable | Value |
| --- | --- |
| `VITE_COGNITO_USER_POOL_ID` | CDK output `MailUserPoolId` |
| `VITE_COGNITO_CLIENT_ID` | CDK output `MailUserPoolClientId` |
| `VITE_COGNITO_DOMAIN` | CDK output `MailCognitoDomain`, as is |
| `MAIL_WEB_DEPLOY_ROLE_ARN` | CDK output `MailWebDeployRoleArn` |
| `MAIL_WEB_BUCKET` | CDK output `MailWebBucketName` |
| `MAIL_WEB_DISTRIBUTION_ID` | CDK output `MailWebDistributionId` |
| `AWS_REGION` | The stack's region (defaults to `us-east-1` if unset) |

The job has no `environment:` key on purpose: it would change the OIDC token subject the deploy role trusts.

## Look

The app is a rounded window on a pale blue ground (`--bp-frame-ground`) with a light sidebar under the dark lockup, the open conversation as a solid blue row, and messages as white cards on grey. On a phone the list is a white sheet on the same ground. Sign-in, no access, not found, errors and the loading screens use the Blueprint website's blue field (`--bp-field`) with the white lockup and the duck (`src/app/PageState.tsx`).

Brand files (mark, wordmarks, the duck) are listed in one place, `src/assets/brand.ts`, with the export sizes and measurements used by the lockup CSS. The mark and wordmarks are exported at exactly the size they are shown, at 1x, 2x and 3x, and served with `srcset`; re-export them from the source artwork, which isn't in this repository, rather than resizing them in CSS. Byte is drawn in SVG (`src/design/mascots/Byte.tsx`). Favicons are in `public/`. Byte appears in empty lists and panes; the duck on full-page states.

## Layout

- `src/design/` tokens, base styles, the Tailwind bridge and components (buttons, menus, field rows, chips, popovers, pickers, inline confirm). Components read only CSS variables from `tokens.css`. See "Styling" in `AGENTS.md`.
- `src/api/` the API client, contract types, and the data layer: TanStack Query option factories (`queries.ts`), cache updates shared by every write (`cache.ts`) and the query client (`queryClient.ts`). Mail is never written to IndexedDB or `localStorage`.
- `src/auth/` sign-in mode, Amplify wrapper, return path.
- `src/app/` shell: `/me` loading, routing, sign-in pages, sidebar (two styles), counts, preferences, slots.
- `src/features/inbox/` list pane, thread pane, settings pane, phone layout.
- `src/features/thread/` conversation reading and the details panel.
- `src/features/compose/`, `editor/`, `settings/` the composers, the rich text editor and settings.
- `src/features/design-specimen/` the `/design` page.
- `src/features/lazy.tsx` the composers, settings and the editor load on demand (`main.tsx` wraps each in `LoadBoundary` and `Suspense`).
- `src/dev/` development-only stress data. `e2e/` Playwright flows, the API contract test and the stress checks.
- `scripts/` the check for files copied from the backend, the notices generator and the `dist/` check.

## Wiring compose and settings

`<App slots={...} />` (`src/main.tsx`) takes `MailShellSlots` from `src/app/slots.ts`. Each control appears only when its slot is set:

- `renderNewEmail({ me, mailboxId, onClose })` adds New email to the sidebar and the phone header and renders the composer while it is open. `mailboxId` is the mailbox the list is scoped to.
- `renderReplyComposer({ me, conversation, mailbox })` renders under the last message of an open conversation.
- `warmCompose()` loads the composer's code in the background (after the inbox settles, or when a row is hovered).
- `settings: { sections, render({ me, section, onNavigate }) }` adds Settings to the account menu and the `/settings/{section}` routes. The first section is the default.

A confirmed send updates the shared query cache itself (conversation, list rows, counts), so the shell needs no callback. When the signed-in member changes, `App` drops every cached query except `/me`.

## Security

- Incoming email HTML is sanitized by the mail service and rendered in a sandboxed iframe with no scripts, forms or remote loads. The only exception is images from the app's own `/brand/` folder (the signature wordmark in mail the E-Board sent).
- The API checks every request's Cognito token and requires the `eboard-mail` group. There are no per-mailbox permissions: every member of the group sees every shared mailbox.
- The local dev sign-in is accepted only by the local API, and production builds ignore it.

Report vulnerabilities privately as described in [SECURITY.md](SECURITY.md), not in public issues.

## Licence

- Code: MIT, see [LICENSE](LICENSE).
- Brand artwork: the Blueprint logo mark and wordmark are Blueprint's shared marks; Byte, the duck and the other Stevens Blueprint art are all rights reserved. Neither is covered by the MIT licence. See [ASSETS.md](ASSETS.md).
- Third-party software and the Inter typeface: `public/THIRD_PARTY_NOTICES.txt` and `public/fonts/OFL.txt`, both published with the site.
