// Browser speech recognition helpers. Chrome, Edge and Safari expose the API as
// SpeechRecognition or webkitSpeechRecognition. Firefox does not, so callers must
// treat support as optional.

/** @import { UiKey } from './types.ts' */

/**
 * The parts of the Web Speech API's SpeechRecognition that this app uses. TypeScript's DOM library
 * does not describe it yet.
 * @typedef {object} Recognition
 * @property {string} lang
 * @property {boolean} continuous
 * @property {boolean} interimResults
 * @property {number} maxAlternatives
 * @property {(() => void) | null} onstart
 * @property {((event: { results: ArrayLike<RecognitionResult> }) => void) | null} onresult
 * @property {((event: { error: string }) => void) | null} onerror
 * @property {(() => void) | null} onend
 * @property {() => void} start
 * @property {() => void} stop
 * @property {() => void} abort
 */
/** @typedef {ArrayLike<{ transcript: string }> & { isFinal: boolean }} RecognitionResult */
/** @typedef {new () => Recognition} RecognitionClass */

// Locales to try for each app language, in order. Browsers differ on how they
// name Punjabi in Gurmukhi script. No browser recognises Sanskrit, so it uses
// Hindi, which shares the Devanagari script.
/** @type {Record<string, string[]>} */
const locales = {
  en: ['en-IN'],
  hi: ['hi-IN'],
  hinglish: ['hi-IN'],
  bn: ['bn-IN'],
  gu: ['gu-IN'],
  kn: ['kn-IN'],
  ml: ['ml-IN'],
  mr: ['mr-IN'],
  or: ['or-IN'],
  pa: ['pa-Guru-IN', 'pa-IN'],
  ta: ['ta-IN'],
  te: ['te-IN'],
  sa: ['hi-IN'],
  as: ['as-IN'],
  brx: ['brx-IN', 'hi-IN'],
  doi: ['doi-IN', 'hi-IN'],
  ks: ['ks-IN', 'ur-IN'],
  kok: ['kok-IN', 'hi-IN'],
  mai: ['mai-IN', 'hi-IN'],
  ne: ['ne-NP', 'ne-IN'],
  sd: ['sd-IN', 'hi-IN'],
  ur: ['ur-IN', 'ur-PK'],
  // No browser recogniser or close relative exists for these two, so voice input is hidden.
  mni: [],
  sat: [],
};

/**
 * @param {{ SpeechRecognition?: RecognitionClass, webkitSpeechRecognition?: RecognitionClass }} [scope]
 * @returns {RecognitionClass | null}
 */
export const speechRecognitionClass = (scope = /** @type {any} */ (globalThis)) =>
  scope.SpeechRecognition || scope.webkitSpeechRecognition || null;

/** @param {string} language */
export const recognitionLocales = (language) => (Object.hasOwn(locales, language) ? locales[language] : locales.en);

// Joins everything the recogniser has heard so far. `final` is true once every
// segment is finished.
/** @param {ArrayLike<RecognitionResult | null | undefined> | null | undefined} results */
export function transcriptFrom(results) {
  const segments = Array.from(results || [], (result) => ({
    text: String(result?.[0]?.transcript ?? '').trim(),
    final: Boolean(result?.isFinal),
  })).filter((segment) => segment.text);
  return {
    text: segments
      .map((segment) => segment.text)
      .join(' ')
      .replace(/\s+/g, ' '),
    final: segments.length > 0 && segments.every((segment) => segment.final),
  };
}

// Dictation is added after whatever the user had already typed.
/**
 * @param {string | null | undefined} base
 * @param {string | null | undefined} spoken
 */
export function joinDraft(base, spoken, limit = 3000) {
  return [String(base ?? '').trim(), String(spoken ?? '').trim()].filter(Boolean).join(' ').slice(0, limit);
}

// Maps a SpeechRecognition error code to a UI message key, or null to stay quiet.
/**
 * @param {string} code
 * @returns {UiKey | null}
 */
export function recognitionProblem(code) {
  switch (code) {
    case 'aborted':
      return null;
    case 'not-allowed':
    case 'service-not-allowed':
      return 'micDenied';
    case 'no-speech':
      return 'micNoSpeech';
    case 'audio-capture':
      return 'micNoDevice';
    case 'language-not-supported':
      return 'micLanguage';
    default:
      return 'micFailed';
  }
}
