# Rakt Khoj

Rakt Khoj is a voice-first prototype for finding blood services in India. Speak into your browser's microphone or dictate with Wispr Flow, review the interpreted details and search public e-RaktKosh listings. The same conversation can check reported stock, look up blood centre contacts or find upcoming donation camps.

## Run with Docker

```sh
docker compose up --build
```

Open [Rakt Khoj on localhost](http://localhost:3000). Select a language, then choose **Try a demo → Try blood stock**. You can review the request and see sample results without an account, API keys or a `.env` file.

For a local run with Node 24, use `npm ci`, `npm run build` and `npm start`.

## Check your changes

- `npm run check` runs the type check, lint, formatting check and logic tests together. CI runs each of them.
- `npm run typecheck` checks types with TypeScript. The interface is written in TypeScript (`.ts`, `.tsx`); the server and shared logic stay plain `.mjs` that Node runs directly, typed with JSDoc comments.
- `npm run lint` runs ESLint, including React's hook rules. `npm run format` formats everything with Prettier, and `npm run format:check` only reports.
- `npm test` runs the logic and server tests. They need no network or keys.
- `npm run build` then `npm run test:browser` drives the app in headless Chrome or Edge: the main screens, offline use, a 320px-wide phone in every language and an [axe](https://github.com/dequelabs/axe-core) accessibility check. e-RaktKosh and the model are faked. Set `CHROME_PATH` if the browser is not found.
- `npm run eval` sends [sample sentences](scripts/interpret-sentences.json) in 19 languages to the real model and lists the ones it misreads. It needs `GROQ_API_KEY`, uses about 56,000 tokens and takes about nine minutes. Add language codes to run a part, for example `npm run eval -- hi ta`. The sentences were drafted without native speakers.

## Host the demo on Render

Connect the GitHub repository to Render as a Blueprint. `render.yaml` deploys the existing Dockerfile as a free Oregon web service and checks `/api/health`. Do not move it to Singapore: a service there could not reach e-RaktKosh. Open the assigned `onrender.com` URL and run **Try a demo** from start to finish. Render's free service can take time to wake after inactivity.

To enable live dictation interpretation, set `GROQ_API_KEY` in the Render service's environment settings. Keep `.env` local. Live results depend on e-RaktKosh responding.

Requests are limited to 40 per minute for each visitor. Behind a proxy or load balancer, set `TRUST_PROXY_HOPS` to the number of proxies in front of the app, for example `1` for one load balancer. The app then reads the visitor's address from `X-Forwarded-For`. Leave it unset when the app is reached directly, otherwise a caller could forge the header to avoid the limit. If it is wrong, every visitor shares one limit.

## Admin area

`/admin/` is a private page for the site's owners. Admins sign in with Google, issue and revoke API keys, see how often each key is used and read an audit log of every sign-in and key change. Visitors never need an account to search. The audit log names the admin and the key involved; it never holds dictation, search filters, visitor addresses or patient details, and API keys are stored only as hashes.

To turn it on, set these in `.env` or the Render service's environment settings, then restart:

1. **Storage.** Render's free plan loses its files on every restart, so the data lives in [Turso](https://turso.tech) (hosted SQLite with a free plan). Create a database in a US region near Oregon, then set `DATABASE_URL` to its `libsql://…` address and `DATABASE_TOKEN` to a token made with `turso db tokens create <name>`. For local development, `DATABASE_URL=file:data/rakt-khoj.db` uses a file instead. Without `DATABASE_URL`, everything is kept in memory and lost on restart; the admin page warns about this. Tables are created on first use. Sessions expire after 12 hours, API call counts are kept for 90 days and audit entries for a year.
2. **Google sign-in.** In [Google Cloud](https://console.cloud.google.com/apis/credentials), create an OAuth client ID of type *Web application*. Add `<your site>/api/auth/callback` as an authorised redirect URI, for example `https://rakt-khoj-1.onrender.com/api/auth/callback` (and `http://localhost:5173/api/auth/callback` for `npm run dev`). Set `GOOGLE_CLIENT_ID` and `GOOGLE_CLIENT_SECRET`. The consent screen only needs the `email` scope.
3. **Who gets in.** Set `ADMIN_EMAILS` to the Google addresses allowed in, separated by commas, and `PUBLIC_URL` to the site's own address with no trailing slash, exactly as visitors open it. Removing an address ends that admin's sessions.

## Public API

Other apps can read the same listings with a key from the admin area. The API takes structured filters only, so it never spends the Groq quota. It is described in OpenAPI 3.1 at `/api/v1/openapi.json`.

```sh
curl -H "Authorization: Bearer $RAKT_KHOJ_KEY"   "https://rakt-khoj-1.onrender.com/api/v1/stock?state=Chandigarh&district=Chandigarh&group=O%2B&component=Packed%20Red%20Blood%20Cells"
```

- `GET /api/v1/stock` (state, district, group, component, optional units and governmentOnly), `/api/v1/centres` (state, optional district), `/api/v1/camps` (state, optional district, startDate and endDate) and `/api/v1/catalog`, which lists the accepted states, districts, groups and components.
- Answers are `{ data, meta }`. `meta.stale` is `true` when e-RaktKosh is not answering and an older answer was used; apps must show that it may be out of date. `meta.notice` repeats that the data is unofficial and should be confirmed with the centre.
- Each key has a daily limit chosen by the admin (default 1,000 calls, reset at 00:00 UTC) and 60 calls a minute. Over a limit the answer is `429` with `Retry-After`.
- Send the key in the `Authorization` or `X-API-Key` header, never in a URL. Any website may call the API (CORS is open), but a key in public web page code can be copied, so keep it on a server.

## Try the prototype

1. Open **Try a demo** and choose **Try blood stock**. The example omits the component, so the app asks what the doctor's request says and keeps Search disabled.
2. Choose **Say “packed red blood cells”**, review the details and confirm the search. The results are visibly fictional.
3. Say **Government centres only** using the sample button. Confirm again, then change the blood group to B negative. The centre filter is preserved and the remaining listing shows that the reported quantity is below the request.

Open **Try centre contacts** or **Try donation camps** for the other keyless walkthroughs.

For live voice search, copy `.env.example` to `.env` and set `GROQ_API_KEY` locally. Restart the Node server or recreate the Compose container. Tap **Speak** and say your request. Your words appear as you talk, and the app sends them after 700 ms without edits. Typing, pressing Escape or turning off **Auto-send** cancels the timer. Wispr Flow still works: focus the field, use your Flow shortcut, and the pasted transcript is sent the same way. Use Enter or **Send** for typed requests, or turn off **Auto-send pasted text** to review every request before sending. Answer clarifying questions by dictating again, then say **Confirm search**. Say **Read results** for a spoken summary. The browser receives text through the field, so a Wispr developer key is unnecessary.

Try “Find blood centre contacts in Lucknow,” then “Find donation camps there this weekend.” Camps default to the next seven days, starting today in India, if no dates are supplied.

Choose a language the first time you open the app. The picker offers English, Hinglish and all 22 languages of the Eighth Schedule of the Constitution, in three tiers. Your choice changes the interface and spoken replies. Names and addresses supplied by e-RaktKosh and the official blood component labels remain as published. Use the language button in the header to change your choice.

| Tier | Languages | Interface | Spoken replies | Labelled |
| --- | --- | --- | --- | --- |
| Voiced | Hindi, Bengali, Gujarati, Kannada, Malayalam, Marathi, Odia, Punjabi, Tamil, Telugu, Sanskrit (plus Hinglish on the Hindi model) | Translated | Ninada voice downloaded to the browser | Reviewed |
| Device voice | Assamese, Dogri, Konkani, Maithili, Nepali, Sindhi, Urdu | Translated (Urdu is shown right-to-left; Sindhi is written in Devanagari) | The device's own speech voice, if it has one; otherwise replies stay on screen | **Beta** |
| Dictation only | Bodo, Kashmiri, Manipuri, Santali | English interface | Device voice in English | **Beta** |

Beta languages show a notice that their wording has **not been reviewed by native speakers**. The translations of the seven device-voice languages were drafted without a native reviewer, so treat them as a starting point. Pull requests from native speakers are especially welcome (see `src/ui-translations.json`). Bodo, Kashmiri, Manipuri and Santali are deliberately left untranslated until native translators can supply them; you can still dictate in them where the browser supports it, and Manipuri and Santali have no browser recogniser, so the microphone button is hidden for those two. Ol Chiki (Santali) and Meetei Mayek (Manipuri) labels use bundled Noto fonts.

Spoken replies are on by default. Ninada runs the selected ONNX voice in the browser. The initial voice weights are about 28 MB plus the shared runtime. The browser remembers your selection and caches the weights when storage permits. Clearing site data clears both. If setup fails, retry it or use a matching device voice if available. Live interpretation and stock data still require their online services.

Ninada's [runtime code](https://github.com/hemanth/ninada) is MIT and its [model weights](https://huggingface.co/gnumanth/ninada) are CC BY 4.0. The app fetches only the selected voice from a pinned model revision.

The download dialog reports model bytes and can be dismissed while setup continues. The browser prefers Ninada’s lighter mobile model for each language and falls back to the Studio weights if the download fails. Fixed clarifications play bundled WAVs when available. When the confirmation instruction is bundled, Ninada synthesizes the request details and the player joins both parts before starting one continuous clip. `node scripts/render-prompts.mjs en hi` regenerates recordings for specific languages. Search results open on a separate screen before the worker generates their spoken summary. **Back to search** keeps the confirmed request and stops playback.

## On a phone, on a slow connection and offline

- **Install:** the app can be installed from the browser. Where the browser offers it, an **Install app** button appears at the bottom. On iPhone, use Safari's **Add to Home Screen**.
- **Offline:** after one visit the app opens without a connection and says it is offline. The last live results stay on the device for up to 24 hours under **View saved results**, so contacts remain reachable. A new search needs the internet.
- **Low-data mode:** choose it above the language list, or in the voice download window, to skip the voice download and use the device's own voice. It starts on when the browser reports data saving or a 2G connection.
- **Calling and directions:** each listing with a phone number has a **Call now** button. **Directions** opens Google Maps with the centre's published name and address. Results are not sorted by distance: e-RaktKosh replies carry no coordinates, and its own nearby lookup returned no listings when checked in December 2026.

The wording added for these features has **not been reviewed by native speakers in any language**, including the otherwise reviewed ones.

## Data and dependencies

- The **Speak** button uses the browser's built-in speech recognition (Chrome, Edge and Safari; Firefox does not offer it, so type or use Wispr Flow there). Browsers usually send the audio to their own speech service, such as Google's in Chrome, so Rakt Khoj shows a notice beside the button. The microphone switches off whenever the app speaks, you type, or you leave the screen. Rakt Khoj itself receives only the recognised text and never the audio. Sanskrit has no browser recogniser, so it listens for Hindi.
- [Wispr Flow](https://wisprflow.ai/developers) is an alternative that handles speech input on the user's device. Rakt Khoj receives text and asks users to leave out patient names and IDs.
- [Groq structured outputs](https://console.groq.com/docs/structured-outputs) turn the current dictation and previously interpreted filters into a search plan. The server validates location, group and component against the e-RaktKosh catalogue. Stock and centre details come directly from the data source, outside the model.
- Live stock search goes through the Node server, which uses the request made by the [official e-RaktKosh stock form](https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/stockAvailability.cnt) and falls back to the [public portal](https://eraktkosh.mohfw.gov.in/eraktkoshPortal/). If the server cannot answer, the browser calls the stock form itself. The public portal also supplies centre contacts and camp schedules. Lookups send only the required search filters and omit credentials. These endpoints could change without notice.
- Live results carry their source and report timestamps. Invalid quantities and test listings have unknown stock. Confirm stock and collection requirements with the centre and hospital team. The app provides lookup only.
- If e-RaktKosh or Groq is unavailable, the app shows an error. You can open the official portal or choose **Try a demo** for fictional results.

Conversation state lives in the current browser page. The app keeps no transcript, and its database holds only what the admin area needs: admin sessions, hashed API keys, daily API call counts and the audit log. The browser keeps the language and low-data choices, and the last live results (public listings and the search filters, including blood group) for up to 24 hours; **Delete saved results** removes them. The Groq API receives the submitted transcript and structured search context for interpretation.

## Reliability and monitoring

- The server reuses e-RaktKosh answers from memory: stock for 1 minute, camps for 10 minutes and centre contacts for 1 hour. The "Retrieved" time on screen is when e-RaktKosh actually answered.
- When every endpoint is failing, the server shows its last good answer with a warning that it may be out of date: stock up to 30 minutes old, camps up to 6 hours and contacts up to 24 hours. For stock, the browser tries e-RaktKosh itself first. This memory is lost when the server restarts.
- A network or server error from e-RaktKosh or Groq is retried once. After three failed calls in a row, the server stops calling that e-RaktKosh endpoint for 30 seconds and answers immediately instead.
- `GET /api/health` shows each endpoint as `ok`, `failing`, `down` or `unknown` (not asked since startup). `ok` stays `true` while e-RaktKosh is down, so the host does not restart a working app.
- `npm run canary` checks all four endpoints against Chandigarh listings. A [scheduled workflow](.github/workflows/canary.yml) runs it daily.
- Logs are one JSON object per line. They record routes, status codes, timings and source failures, never dictation, search filters, visitor addresses, admin addresses or keys.

## Licence

Rakt Khoj is released under the [MIT licence](LICENSE). Third-party code and assets keep their own licences, including the Ninada voice weights (CC BY 4.0, see above) and the bundled Noto fonts.
