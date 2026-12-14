# Rakt Khoj: project summary

Rakt Khoj is a voice-first finder for blood stock, blood-centre contacts and donation camps in India.

- Live: https://rakt-khoj-1.onrender.com
- Code: https://github.com/atishay01/rakt-khoj

## How it works

1. The visitor speaks or types a request in their language.
2. A Groq model turns it into a structured search.
3. The visitor checks the details and confirms.
4. Results come from the public e-RaktKosh portal and can be read aloud.

It is an independent project, not affiliated with e-RaktKosh. It only looks information up and never asks for patient names or IDs.

## Before and after

"Before" is the hackathon prototype as of 30 November 2026. "After" is the project as of 15 December 2026.

| Area | Before | After |
| --- | --- | --- |
| Languages | 13 options | 24: all 22 scheduled languages plus English and Hinglish |
| Voice input | Through the Wispr Flow app | Also the browser's own microphone |
| Spoken replies | Ninada voices | Also device voices for seven more languages (beta), and right-to-left Urdu |
| When e-RaktKosh fails | Error message | Retries, caching, pausing a failing source and labelled older results |
| Offline and slow networks | Needed a connection | Installable app, results saved for 24 hours, low-data mode |
| Results | Call links | Call and directions buttons |
| Code | One 573-line main screen file in JavaScript | Components and hooks, browser code in TypeScript |
| Quality checks | 16 tests, no automated pipeline | 59 tests, 11 browser tests with accessibility checks, linting, CI |
| Monitoring | Health check | Also a daily e-RaktKosh check and structured logs |
| Admin and API | None | Built and deployed, not switched on |
| Hosting | Set up for Render Singapore | Live on Render in the US |
| Repository | Hackathon code | Public on GitHub |

## Phases

1. **Hardening and languages:** CI, better rate limiting, compression, graceful shutdown, microphone input and the extra languages.
2. **Reliability:** server-first stock search with a browser fallback, caching, retries, circuit breaker and daily check.
3. **Real users:** offline app, low-data mode, accessibility tests and an evaluation of how the model reads sample sentences.
4. **Cleanup:** large files split, TypeScript, linting and formatting.
5. **Admin and public API:** Google sign-in, API keys, usage limits and an audit log.

## Open items

- The admin area needs a Turso database and Google sign-in settings. It has only been tested against fakes.
- Microphone input, installing and offline use are untested on a real phone.
- The seven device-voice translations have no native-speaker review. Bodo, Kashmiri, Manipuri and Santali use an English interface.
- The free Groq key allows about 6 requests a minute across all visitors.
- The last full sentence evaluation had 3 known misses.
- No licence is merged yet. An MIT licence is proposed in its own pull request, pending confirmation from the original prototype author.
- e-RaktKosh sometimes mislabels centres. A Chandigarh search returned a record named after Shahdol (Madhya Pradesh) at a Chandigarh address. The app now warns when a centre's name mentions a different district, but it cannot correct the source data.

## Credit

The original prototype was committed by `karn8`.
