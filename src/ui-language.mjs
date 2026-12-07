import { english } from './ui-english.mjs';
import catalogs from './ui-translations.json' with { type: 'json' };
/** @import { Translate, UiKey } from './types.ts' */

/** @type {Record<string, Partial<Record<UiKey, string>>>} */
const translations = catalogs;

/**
 * The interface text for a language, with English for anything missing.
 * @param {string} language
 * @returns {Translate}
 */
export function uiText(language) {
  const messages = translations[language] || english;
  return (key, values = {}) =>
    (messages[key] ?? english[key]).replace(/\{(\w+)\}/g, (_, name) => String(values[name] ?? ''));
}
