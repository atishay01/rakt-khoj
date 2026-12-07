# Rakt Khoj

Voice-first finder for blood stock, blood-centre contacts and donation camps in India. A visitor speaks or types a request in one of 24 language options, a Groq model turns it into a structured search, and the results come from the public e-RaktKosh portal. Replies can be spoken aloud.

Independent prototype: not affiliated with e-RaktKosh. It is a lookup tool only and must never ask for or store patient names or IDs.

## Commands

- `npm run dev` runs Vite (UI) and the Node server (`--watch`) together.
- `npm run check` runs `typecheck`, `lint`, `format:check` and `npm test`; run it before handing work back. `npm run format` fixes formatting.
- `npm test` runs `node --test tests/*.test.mjs`: plain Node tests with no browser or network.
- `npm run test:browser` (after `npm run build`) drives `dist/` in headless Chrome/Edge with an axe check; CI runs it. Run it after any UI change.
- `npm run eval [language ids]` checks the real model against `scripts/interpret-sentences.json`. It spends the owner's Groq quota, so run only what you need.
- `npm run build` builds the UI into `dist/`. `npm start` serves `dist/` and the API on `PORT` (default 3000).
- `npm run canary` checks the live e-RaktKosh endpoints (needs network; `.github/workflows/canary.yml` runs it daily).
- `npm audit --omit=dev --audit-level=high` must stay clean; CI enforces it.
- `node scripts/render-prompts.mjs en hi` regenerates the bundled Ninada prompt WAVs in `public/audio/prompts` for the languages given.
- Needs Node 24 or newer. Without `GROQ_API_KEY` the app still works in demo mode.

## Layout

- `server/app.mjs`: `createApp()` on plain `http`. Routes: `GET /api/health`, `POST /api/interpret`, `/api/demo`, `/api/search`. It also does per-visitor rate limiting (`TRUST_PROXY_HOPS`) and brotli/gzip static serving. No framework, so keep it dependency-free. `server/index.mjs` is only the entry point (`.env`, listen, graceful shutdown).
- `server/eraktkosh.mjs`: which endpoints answer each search, with cache lifetimes. `server/upstream.mjs`: cache, retry and circuit breaker. `server/log.mjs`: JSON line logs.
- `server/stock-form.mjs`: stock form URL and parser, shared with the browser. Any server file imported by `src/` must be listed in the Dockerfile build stage (a test checks this).
- `server/domain.mjs`, `server/catalog.json`: filters validated against the e-RaktKosh catalogue (location, blood group, component). `server/language.mjs`: normalises dictated place names. `server/groq-json.mjs`: Groq structured outputs.
- `src/saved-results.mjs` (last results kept on the device, 24 h), `src/low-data.mjs`, `src/stock-fallback.mjs` (fresh server, then browser, then stale server).
- `src/service-worker.js`: template that the plugin in `vite.config.ts` turns into `dist/sw.js`. It must never cache `/api/`.
- `src/main.tsx` only mounts the app. `src/App.tsx` holds the screen state and the actions (search, speak, reset); its parts are in `src/components/` and its hooks in `src/hooks/` (`use-voice.ts` spoken replies and voice download, `use-auto-send.ts`, `use-browser-status.ts`, `use-modal-dialog.ts`). `src/api.ts` calls the server. `src/types.ts` holds the shared shapes (`Plan`, `SearchResult`, …) for both browser and server. `src/stock-source.mjs`: browser-side stock lookup, used only when `/api/search` fails.
- `src/voice-languages.mjs`: the language registry (see below). `src/replies.mjs`: spoken reply text. `src/ui-english.mjs` and `src/ui-translations.json`: interface strings.
- `src/speech-input.mjs`, `src/hooks/use-speech-input.ts`: browser microphone dictation. `src/device-voice.mjs`: device speech voice matching. `src/voice-engine.mjs`, `src/voice-worker.ts`, `src/voice-runtime.ts`, `src/ninada-player.ts`: in-browser Ninada ONNX text-to-speech in a worker.
- Admin and API (Phase 5): `server/db.mjs` (storage: Turso over HTTPS, a `node:sqlite` file or memory, chosen by `DATABASE_URL`; schema and clean-up in `prepared()`), `server/auth.mjs` (Google sign-in with PKCE, sessions, `ADMIN_EMAILS` allowlist, same-origin check), `server/api-keys.mjs` (hashed keys, per-key daily and minute limits), `server/audit.mjs`, `server/admin.mjs` (`/api/auth/*`, `/api/admin/*`), `server/public-api.mjs` and `server/openapi.json` (`GET /api/v1/*`), `server/search.mjs` (search shared by the app and the API), `server/http.mjs` (helpers). The admin page is a second Vite entry: `admin/index.html` and `src/admin/`, served at `/admin/` and kept out of the service worker's offline cache.
- `render.yaml`, `Dockerfile`, `docker-compose.yml`: Render/Docker deployment. `.github/workflows/ci.yml`: tests, build, audit, Docker build and health check.

## Language system (read before touching it)

The registry in `src/voice-languages.mjs` has three tiers. Each entry has `id, label, name, model, locale, voices, rtl, beta, translated`:

1. **Ninada-voiced** (12): has a `model`, translated, reviewed. Ninada only supports en, hi, bn, gu, kn, ml, mr, or, pa, ta, te, sa. Hinglish reuses the Hindi model.
2. **Device-voice** (as, doi, kok, mai, ne, sd, ur): `model: null`, `translated: true`, `beta: true`. Spoken with the browser's own voice via `pickVoice`; if none exists the reply stays on screen. The `regional` profile block between `// generated:start` and `// generated:end` is generated data for these languages; edit it carefully, not by hand-patching one language.
3. **Dictation-only** (brx, ks, mni, sat): `translated: false`. The interface falls back to English through `interfaceLanguage()`, so always use that and `interfaceLocale()` when picking UI text or `lang` attributes, never the raw language id.

Rules that are easy to break:

- `ui-english.mjs` is the source of truth for string keys (135). Every language in `ui-translations.json` needs every key with the same `{placeholders}`; `tests/ui-language.test.mjs` enforces this. Adding a key means adding it to every catalog.
- Scripts that sanscript cannot transliterate (Arabic, Ol Chiki, Meitei) keep place names in Latin (`keepsLatin` in `src/replies.mjs`). Do not call sanscript with those schemes; it throws or garbles.
- `<html dir>` is only `rtl` when a language is `rtl && translated` (currently Urdu). Use CSS logical properties, not left/right.
- Device voice matching compares the full language subtag (`kok` must not match Korean `ko`).
- The nine strings added with offline and low-data support (`callNow` to `lowDataHelp`) have no native review in any language. Of the older strings, only the seven device-voice translations lack it. Never present a translation as reviewed unless a native speaker signed it off, and keep the Beta labelling honest.
- Offline, stale and saved results must always be labelled as possibly out of date, on screen and when read aloud.

## Conventions and gotchas

- ES modules only. Browser-only code is TypeScript (`.ts`, `.tsx`, compiled by Vite). Anything Node runs (server, scripts, and `src` modules the server, tests or scripts import) stays `.mjs` with JSDoc types, so the server needs no build step. `tsconfig.json` checks both with `checkJs` and `noEmit`. Shared types live in `src/types.ts` and are pulled into `.mjs` with `/** @import { Plan } from '../src/types.ts' */`.
- Tests are linted but not type-checked: their fixtures are deliberately partial.
- Prettier owns formatting (120 columns, single quotes). The generated `regional` block in `voice-languages.mjs` is marked `prettier-ignore`. ESLint includes the React Compiler hook rules: do not mutate a hook's returned values or set state synchronously at the top of an effect; derive it instead.
- Keep the server dependency-free and keep audio, patient data and API keys out of logs and URLs.
- The microphone is always stopped when the app speaks, the user types, submits or leaves the screen. Preserve that when changing the mic hook.
- `TRUST_PROXY_HOPS` is deliberately unset in `render.yaml` because Render's proxy hop count has not been verified. Setting it wrong lets visitors spoof their IP for rate limiting.
- e-RaktKosh endpoints are unofficial public endpoints and can change without notice; code must degrade to a clear message instead of throwing.
- Git: `origin` is another account's repo (karn8). The owner's repo is the `mine` remote (atishay01/rakt-khoj). Do not push, commit or open PRs unless asked.

## Project status (December 2026)

The goal is to take this from a hackathon prototype to a production-grade public GitHub project. The owner prefers features first and polish later, and wants a finished product they can publish. The repo is private for now; making it public is not yet decided.

Phases, each merged into `main` of atishay01/rakt-khoj by PR:

1. Hardening, browser microphone input, all 22 scheduled languages plus Hinglish (PR #1).
2. Reliability: server-first stock search with browser fallback, cache, retry, circuit breaker, daily canary, JSON logs (PRs #2, #4).
3. Real users: installable offline app, saved results, low-data mode, call and directions buttons, accessibility tests, `npm run eval` (PR #3).
4. Split `main.jsx` into components and hooks, TypeScript, ESLint, Prettier, GitHub Actions v7 (PR #6). Render region fix: PR #5.
5. Admin area, Google sign-in, audit log, public API (branch `atishay/phase-5`, not yet merged as of 7 December 2026).

Phase 5 decisions the owner made (December 2026):

- Storage: Turso free tier (hosted SQLite reached with `fetch`, so the server stays dependency-free). Local dev and tests use `node:sqlite`.
- Logins: admins only, by Google sign-in, allowed by `ADMIN_EMAILS`. No public or blood-centre accounts. Anonymous search is unchanged.
- Public API: structured search only (stock, centres, camps, catalogue). It must never call Groq.
- WhatsApp: skipped for now. If picked up later, it needs a Meta Cloud API account.
- The audit log and API usage never hold dictation, search filters, visitor addresses, patient details or key secrets; keys are stored as SHA-256 hashes and only accepted in headers.
- Going live needs the owner to create the Turso database and Google OAuth client and set the six variables in the Render dashboard (README: Admin area). Until then `/admin/` shows the setup steps.

### Next session: put Phase 5 live (start here)

State on 7 December 2026: all Phase 5 code is on local branch `atishay/phase-5`, **uncommitted** (no commit, no push, no PR yet). `npm run check` (59 tests) and `npm run test:browser` (11 tests) pass, and the Docker image builds. Check `git status` first: the work exists only in this folder, so do not switch branches with `git switch -f`, stash or reset it away.

The owner will bring these inputs (they asked to supply them in the next session, not before):

1. A Turso database (US region, near Render's Oregon): its `libsql://…` URL and an auth token.
2. A Google OAuth client (type Web application): client ID and client secret. Its authorised redirect URIs must include `https://rakt-khoj-1.onrender.com/api/auth/callback` and, for local testing, `http://localhost:5173/api/auth/callback`.
3. The admin Google address(es) for `ADMIN_EMAILS`.

If the owner has not created them yet, walk them through it in simple steps (README: Admin area).

Then, in order:

1. Put the values in the local `.env` only (git-ignored): `DATABASE_URL`, `DATABASE_TOKEN`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`, `ADMIN_EMAILS`, and `PUBLIC_URL=http://localhost:5173`. Never write the token or secret into CLAUDE.md, memory, commits, logs, URLs or chat summaries.
2. `npm run dev`, open `http://localhost:5173/admin/`, sign in with Google, create a key, call `/api/v1/stock` with it, revoke it, and check the audit log. This is the **first test against real Turso and real Google**: until now both were faked in tests, so fix anything that differs (Turso's HTTP API: https://docs.turso.tech/sdk/http/reference). Vite listens on 127.0.0.1; if `localhost` does not load, use `127.0.0.1:5173` for both `PUBLIC_URL` and the Google redirect URI.
3. Run `npm run check`, `npm run build` and `npm run test:browser`. Ask the owner before committing; suggested split: (a) storage, sign-in, audit log and admin page, (b) public API. Push to `mine`, open a PR, merge only when asked.
4. After merge, the owner sets the six variables in the Render dashboard of rakt-khoj-1 (`PUBLIC_URL=https://rakt-khoj-1.onrender.com`). Verify live: sign-in, create a key, an API call, and that keys survive a restart or redeploy (proves Turso, not memory, is in use: the admin page shows Storage).
5. Update this section and the phase list once Phase 5 is live.

### Deployment

- Live: https://rakt-khoj-1.onrender.com, a manually created free Render service in Oregon with `GROQ_API_KEY` set. It auto-deploys from `main`. Phase 4 was confirmed live there.
- e-RaktKosh answers Render's US region and GitHub Actions, but not Render Singapore. The first Blueprint service (rakt-khoj-mzry, Singapore) is suspended. `rakt-khoj.onrender.com` belongs to someone else.
- The canary runs on GitHub's servers, so it does not prove the deployed site can reach e-RaktKosh.
- The free Groq key allows about 8,000 tokens a minute at about 1,300 per request: roughly 6 interpretations a minute across all visitors.

### Known gaps

- No error reporting (Sentry would add a server dependency). Groq has no circuit breaker.
- Results cannot be sorted by distance: e-RaktKosh supplies no coordinates.
- Install, offline use and real speech recognisers have not been tried on a real phone; tests use a fake recogniser.
- `npm run eval`: the last full run had 3 known misses (Assamese "Jaipur" read as Joypur, Dogri "Jammu" read as the state only, the Sindhi word for units missed). It was not rerun after the last prompt change.
- The 7 device-voice translations were written without native speakers (Sindhi, Dogri, Konkani and Maithili are the most doubtful). Bodo, Kashmiri, Manipuri and Santali are deliberately untranslated.
- The browser test that checks Malayalam fits a 320px screen is occasionally flaky.
- Docker and graceful shutdown are verified by CI and once locally (December 2026).
