// Browser speech recognition helpers. Chrome, Edge and Safari expose the API as
// SpeechRecognition or webkitSpeechRecognition. Firefox does not, so callers must
// treat support as optional.

// Locales to try for each app language, in order. Browsers differ on how they
// name Punjabi in Gurmukhi script. No browser recognises Sanskrit, so it uses
// Hindi, which shares the Devanagari script.
const locales = {
  en: ['en-IN'], hi: ['hi-IN'], hinglish: ['hi-IN'], bn: ['bn-IN'], gu: ['gu-IN'], kn: ['kn-IN'],
  ml: ['ml-IN'], mr: ['mr-IN'], or: ['or-IN'], pa: ['pa-Guru-IN', 'pa-IN'], ta: ['ta-IN'],
  te: ['te-IN'], sa: ['hi-IN'],
  as: ['as-IN'], brx: ['brx-IN', 'hi-IN'], doi: ['doi-IN', 'hi-IN'], ks: ['ks-IN', 'ur-IN'],
  kok: ['kok-IN', 'hi-IN'], mai: ['mai-IN', 'hi-IN'], ne: ['ne-NP', 'ne-IN'], sd: ['sd-IN', 'hi-IN'],
  ur: ['ur-IN', 'ur-PK'],
  // No browser recogniser or close relative exists for these two, so voice input is hidden.
  mni: [], sat: [],
};

export const speechRecognitionClass = (scope = globalThis) =>
  scope.SpeechRecognition || scope.webkitSpeechRecognition || null;

export const recognitionLocales = language => Object.hasOwn(locales, language) ? locales[language] : locales.en;

// Joins everything the recogniser has heard so far. `final` is true once every
// segment is finished.
export function transcriptFrom(results) {
  const segments = Array.from(results || [], result => ({
    text: String(result?.[0]?.transcript ?? '').trim(),
    final: Boolean(result?.isFinal),
  })).filter(segment => segment.text);
  return {
    text: segments.map(segment => segment.text).join(' ').replace(/\s+/g, ' '),
    final: segments.length > 0 && segments.every(segment => segment.final),
  };
}

// Dictation is added after whatever the user had already typed.
export function joinDraft(base, spoken, limit = 3000) {
  return [String(base ?? '').trim(), String(spoken ?? '').trim()].filter(Boolean).join(' ').slice(0, limit);
}

// Maps a SpeechRecognition error code to a UI message key, or null to stay quiet.
export function recognitionProblem(code) {
  switch (code) {
    case 'aborted': return null;
    case 'not-allowed':
    case 'service-not-allowed': return 'micDenied';
    case 'no-speech': return 'micNoSpeech';
    case 'audio-capture': return 'micNoDevice';
    case 'language-not-supported': return 'micLanguage';
    default: return 'micFailed';
  }
}
