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

## Known open work

Sentry or other error reporting is not set up (it would add a server dependency), and Groq has no circuit breaker. Results cannot be sorted by distance because e-RaktKosh supplies no coordinates. Install and offline use have not been tried on a real phone. Phase 4 (split `main.jsx`, TypeScript, formatting, lint) is done; next is Phase 5 (logins, audit logs, public API, WhatsApp, admin). It is not verified that e-RaktKosh answers requests from Render or GitHub's servers. The Docker image and graceful shutdown were only verified by CI.
