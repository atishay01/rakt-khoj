// Picks one of the browser's built-in speech voices for a list of languages, in order.
// Language tags differ between platforms ("hi-IN", "hi_IN"), and a three-letter language
// such as Konkani ("kok") must never match a two-letter one such as Korean ("ko").
/** @param {string | null | undefined} tag */
const normalise = (tag) =>
  String(tag || '')
    .replace('_', '-')
    .toLowerCase();

/**
 * @param {SpeechSynthesisVoice[]} voices
 * @param {string[]} locales
 * @returns {SpeechSynthesisVoice | null}
 */
export function pickVoice(voices, locales) {
  for (const locale of locales) {
    const wanted = normalise(locale);
    const language = wanted.split('-')[0];
    const matching = voices.filter((voice) => normalise(voice.lang).split('-')[0] === language);
    const voice =
      matching.find((item) => normalise(item.lang) === wanted && item.localService) ||
      matching.find((item) => item.localService) ||
      matching.find((item) => normalise(item.lang) === wanted) ||
      matching[0];
    if (voice) return voice;
  }
  return null;
}
