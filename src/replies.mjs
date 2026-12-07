/** @import { Camp, Freshness, MissingField, Plan, SearchResult, StockCentre } from './types.ts' */

/** @type {Record<string, Record<MissingField, string>>} */
export const questions = {
  en: {
    state: 'Which state or union territory should we search?',
    district: 'Which district should we search?',
    group: 'What blood group is on the request? Include positive or negative.',
    component: 'What exact blood component is on the request?',
  },
  hi: {
    state: 'किस राज्य या केंद्र शासित प्रदेश में खोजें?',
    district: 'किस ज़िले में खोजें?',
    group: 'पर्ची पर कौन सा ब्लड ग्रुप लिखा है? पॉज़िटिव या नेगेटिव भी बताइए।',
    component: 'डॉक्टर ने पर्ची पर रक्त का कौन सा घटक लिखा है?',
  },
  hinglish: {
    state: 'किस स्टेट में सर्च करें?',
    district: 'किस डिस्ट्रिक्ट में सर्च करें?',
    group: 'पर्ची पर कौन सा ब्लड ग्रुप है? पॉज़िटिव या नेगेटिव भी बताइए।',
    component: 'डॉक्टर की पर्ची पर कौन सा ब्लड कंपोनेंट लिखा है?',
  },
};

/** @type {Record<string, string>} */
const components = {
  'Whole Blood': 'होल ब्लड',
  'Single Donor Platelet': 'सिंगल डोनर प्लेटलेट',
  'Single Donor Plasma': 'सिंगल डोनर प्लाज़्मा',
  'Sagm Packed Red Blood Cells': 'एस ए जी एम पैक्ड रेड ब्लड सेल्स',
  'Random Donor Platelets': 'रैंडम डोनर प्लेटलेट्स',
  'Platelet Rich Plasma': 'प्लेटलेट रिच प्लाज़्मा',
  'Platelet Concentrate': 'प्लेटलेट कॉन्सन्ट्रेट',
  Plasma: 'प्लाज़्मा',
  'Packed Red Blood Cells': 'पैक्ड रेड ब्लड सेल्स',
  'Leukoreduced Rbc': 'ल्यूकोरिड्यूस्ड आर बी सी',
  'Irradiated RBC': 'इरेडिएटेड आर बी सी',
  'Fresh Frozen Plasma': 'फ्रेश फ्रोज़न प्लाज़्मा',
  Cryoprecipitate: 'क्रायोप्रेसिपिटेट',
  'Cryo Poor Plasma': 'क्रायो पुअर प्लाज़्मा',
};
/** @type {Record<string, string>} */
const places = {
  Chandigarh: 'चंडीगढ़',
  Delhi: 'दिल्ली',
  'New Delhi': 'नई दिल्ली',
  Lucknow: 'लखनऊ',
  'Uttar Pradesh': 'उत्तर प्रदेश',
  Nainital: 'नैनीताल',
  Uttarakhand: 'उत्तराखंड',
};
/** @type {Record<string, string>} */
const punjabiPlaces = { Nainital: 'ਨੈਨੀਤਾਲ', Uttarakhand: 'ਉੱਤਰਾਖੰਡ' };
/** @type {Record<string, string>} */
const groupNames = { A: 'ए', B: 'बी', AB: 'ए बी', O: 'ओ', Oh: 'ओ एच' };
/** @type {Record<string, string[]>} */
const groupPronunciations = {
  bn: ['এ', 'বি', 'ও', 'এইচ', 'পজিটিভ', 'নেগেটিভ'],
  as: ['এ', 'বি', 'অ', 'এইচ', 'পজিটিভ', 'নেগেটিভ'],
  ur: ['اے', 'بی', 'او', 'ایچ', 'پازیٹو', 'نیگیٹو'],
  gu: ['એ', 'બી', 'ઓ', 'એચ', 'પોઝિટિવ', 'નેગેટિવ'],
  kn: ['ಏ', 'ಬಿ', 'ಓ', 'ಎಚ್', 'ಪಾಸಿಟಿವ್', 'ನೆಗಟಿವ್'],
  ml: ['എ', 'ബി', 'ഒ', 'എച്ച്', 'പോസിറ്റീവ്', 'നെഗറ്റീവ്'],
  mr: ['ए', 'बी', 'ओ', 'एच', 'पॉझिटिव्ह', 'निगेटिव्ह'],
  or: ['ଏ', 'ବି', 'ଓ', 'ଏଚ୍', 'ପଜିଟିଭ୍', 'ନେଗେଟିଭ୍'],
  pa: ['ਏ', 'ਬੀ', 'ਓ', 'ਐੱਚ', 'ਪਾਜ਼ਿਟਿਵ', 'ਨੈਗੇਟਿਵ'],
  ta: ['ஏ', 'பி', 'ஓ', 'எச்', 'பாசிட்டிவ்', 'நெகட்டிவ்'],
  te: ['ఏ', 'బి', 'ఓ', 'హెచ్', 'పాజిటివ్', 'నెగటివ్'],
};
/**
 * @param {Pick<Plan, 'district' | 'state'> | null | undefined} plan
 * @returns {string}
 */
export const locationLabel = (plan, language = 'en') =>
  [...new Set(/** @type {string[]} */ ([plan?.district, plan?.state].filter(Boolean)))]
    .map((name) =>
      language === 'en' || keepsLatin(language)
        ? name
        : (language === 'pa' && punjabiPlaces[name]) || toScript(places[name] || name, language),
    )
    .join(', ');

// Urdu, Kashmiri, Manipuri and Santali scripts cannot be produced from Devanagari by the
// transliteration library, so names and terms stay as published in those languages.
/** @param {string} language */
const keepsLatin = (language) => {
  const script = regional[language]?.script;
  return Boolean(script) && script !== 'devanagari' && !sanscript.schemes[/** @type {string} */ (script)];
};

/**
 * @param {string} text Devanagari text.
 * @param {string} language
 */
function toScript(text, language) {
  const script = regional[language]?.script || 'devanagari';
  return script === 'devanagari' || keepsLatin(language) ? text : sanscript.t(text, 'devanagari', script);
}

/** @type {Record<string, string>} */
const nativeTerms = {
  blood: 'ब्लड',
  centre: 'सेंटर',
  center: 'सेंटर',
  hospital: 'हॉस्पिटल',
  medical: 'मेडिकल',
  college: 'कॉलेज',
  donation: 'डोनेशन',
  camp: 'कैंप',
  government: 'गवर्नमेंट',
  rotary: 'रोटरी',
  red: 'रेड',
  cross: 'क्रॉस',
  road: 'रोड',
  sector: 'सेक्टर',
  pgi: 'पी जी आई',
  aiims: 'एम्स',
};
const hindiDigits = 'शून्य एक दो तीन चार पाँच छह सात आठ नौ'.split(' ');

/**
 * Rewrites Latin words and digits so the language's voice can say them.
 * @param {string} text
 * @param {string} language
 */
export function normalizeVoiceText(text, language) {
  if (language === 'en') return text;
  const script = regional[language]?.script || 'devanagari';
  const digits = regional[language]?.digits || hindiDigits;
  return text.replace(/[A-Za-z]+|[0-9]+/g, (value) => {
    if (/^\d/.test(value)) return [...value].map((digit) => digits[Number(digit)]).join(' ');
    if (keepsLatin(language)) return value;
    return nativeTerms[value.toLowerCase()]
      ? toScript(nativeTerms[value.toLowerCase()], language)
      : sanscript.t(value.toLowerCase(), 'iast', script);
  });
}

/** @param {string} value A date such as 2026-12-07, in India. */
export function formatDate(value, language = 'en') {
  return new Intl.DateTimeFormat(speechLocale(language), {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
    numberingSystem: 'latn',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value + 'T00:00:00+05:30'));
}

// A report or fetch time, always shown in India's time zone.
/** @param {string} value */
export const formatTime = (value, language = 'en') =>
  new Intl.DateTimeFormat(speechLocale(language), {
    dateStyle: 'medium',
    timeStyle: 'short',
    timeZone: 'Asia/Kolkata',
  }).format(new Date(value));

/** @param {Pick<Plan, 'startDate' | 'endDate'>} plan A camps plan with its dates. */
export function dateRange(plan, language = 'en') {
  const start = formatDate(/** @type {string} */ (plan.startDate), language);
  const end = formatDate(/** @type {string} */ (plan.endDate), language);
  if (start === end) return start;
  return regional[language] ? `${start}, ${end}` : language === 'en' ? `${start} to ${end}` : `${start} से ${end}`;
}

/**
 * Shows "O+Ve" as "O+" and "B-Ve" as "B−".
 * @template {string | null | undefined} T
 * @param {T} value
 */
export function bloodLabel(value) {
  return value?.replace(/ve$/i, '').replace('-', '−');
}

/**
 * @param {string} value
 * @param {string} language
 */
function spokenGroup(value, language) {
  const group = /** @type {string} */ (bloodLabel(value)).slice(0, -1);
  const positive = value.includes('+');
  if (language === 'en') return `${group} ${positive ? 'positive' : 'negative'}`;
  if (groupPronunciations[language]) {
    const [a, b, o, h, plus, minus] = groupPronunciations[language];
    const label = { A: a, B: b, AB: `${a} ${b}`, O: o, Oh: `${o} ${h}` }[group];
    return `${label} ${positive ? plus : minus}`;
  }
  return toScript(`${groupNames[group] || group} ${positive ? 'पॉज़िटिव' : 'नेगेटिव'}`, language);
}

/** @type {Record<Freshness, string>} */
export const freshness = {
  recent: 'Reported within 24 hours',
  old: 'Older stock report',
  unknown: 'Unknown report time',
};

/** @param {string} language */
export function confirmationCue(language) {
  language = interfaceLanguage(language);
  if (regional[language]) return regional[language].check;
  if (language === 'hi') return 'सही है तो कहिए, खोज शुरू करो।';
  if (language === 'hinglish') return 'सही है तो कहिए, सर्च करो।';
  return 'Say “confirm search” to continue.';
}

/**
 * The spoken summary of a request, or the question for its first missing field.
 * @param {Plan} plan
 * @param {MissingField[]} missing
 */
export function readRequest(plan, missing, language = 'en') {
  language = interfaceLanguage(language);
  const locale = regional[language];
  if (locale) {
    if (missing.length) return locale.questions[missing[0]];
    const location = `${locale.location}, ${locationLabel(plan, language)}`;
    const component = plan.component
      ? keepsLatin(language)
        ? plan.component
        : toScript(components[plan.component] || plan.component, language)
      : null;
    const fields =
      plan.task === 'camps'
        ? [locale.camps, location, `${locale.date}, ${dateRange(plan, language)}`]
        : plan.task === 'directory'
          ? [locale.directory, location]
          : [
              `${spokenGroup(/** @type {string} */ (plan.group), language)} ${component}, ${locationLabel(plan, language)}`,
              plan.units && `${plan.units} ${locale.units}`,
              plan.governmentOnly && locale.government,
            ];
    return fields.filter(Boolean).join('. ') + '. ' + confirmationCue(language);
  }
  if (missing.length) return questions[language][missing[0]];
  const location = locationLabel(plan, language);
  const dates = plan.task === 'camps' ? dateRange(plan, language) : null;
  const confirm = confirmationCue(language);
  if (language === 'en') {
    if (plan.task === 'camps') return `Donation camps in ${location}. Dates: ${dates}. ${confirm}`;
    if (plan.task === 'directory') return `Blood centre contacts in ${location}. ${confirm}`;
    return `${spokenGroup(/** @type {string} */ (plan.group), language)}, ${plan.component}, ${location}.${plan.units ? ` ${plan.units} units requested.` : ''}${plan.governmentOnly ? ' Government centres only.' : ''} ${confirm}`;
  }
  if (plan.task === 'camps') return `${location} में रक्तदान शिविर। तारीख: ${dates}। ${confirm}`;
  if (plan.task === 'directory') return `${location} के ब्लड सेंटरों के फ़ोन नंबर। ${confirm}`;
  const component = components[/** @type {string} */ (plan.component)] || plan.component;
  return `${location} में ${spokenGroup(/** @type {string} */ (plan.group), language)} ${component}।${plan.units ? ` ${plan.units} यूनिट चाहिए।` : ''}${plan.governmentOnly ? ' केवल सरकारी सेंटर।' : ''} ${confirm}`;
}

/**
 * The spoken summary of results: how many, and the first three.
 * @param {SearchResult} result
 */
export function readResults(result, language = 'en') {
  language = interfaceLanguage(language);
  const { plan, source } = result;
  // The fields used below are read only for the task that has them.
  const centres = /** @type {(StockCentre & Camp)[]} */ (result.centres);
  const count = centres.length;
  const locale = regional[language];
  if (locale) {
    const summary = [`${locale.results}, ${count}`];
    if (source === 'demo') summary.unshift(locale.demo);
    if (plan.task === 'stock') summary.push(locale.checkStock);
    if (count > 3) summary.push(locale.firstThree);
    for (const centre of centres.slice(0, 3)) {
      /** @type {(string | null)[]} */
      const details = [centre.name];
      if (plan.task === 'camps') details.push(formatDate(centre.date, language), centre.time, centre.venue);
      if (plan.task === 'stock')
        details.push(
          centre.stock === null ? locale.unknown : `${locale.stock}, ${centre.stock} ${locale.units}`,
          centre.freshness === 'recent' ? locale.recent : centre.freshness === 'old' ? locale.old : locale.unknown,
        );
      if (plan.task !== 'stock' && source === 'live' && centre.phone) {
        details.push(`${locale.phone}, ${centre.phone.replace(/\D/g, '').split('').join(' ')}`);
      }
      summary.push(details.filter(Boolean).join(', '));
    }
    return summary.join('. ') + '.';
  }
  const listingType = plan.task === 'camps' ? 'camp' : 'centre';
  const hindi = language !== 'en';
  const summary = hindi
    ? count
      ? `${count} ${plan.task === 'camps' ? 'रक्तदान शिविर' : 'ब्लड सेंटर'} मिले।`
      : 'इस खोज में कोई नतीजा नहीं मिला।'
    : count
      ? `Found ${count} ${listingType} ${count === 1 ? 'listing' : 'listings'}.`
      : 'No listings were returned.';
  const details = centres.slice(0, 3).map((centre) => {
    /** @type {(string | null)[]} */
    const parts = [centre.name];
    if (plan.task === 'camps') parts.push(formatDate(centre.date, language), centre.time, centre.venue);
    if (plan.task === 'stock') {
      const stock =
        centre.stock === null
          ? hindi
            ? 'स्टॉक की जानकारी नहीं है'
            : 'stock unknown'
          : hindi
            ? `रिपोर्ट में ${centre.stock} यूनिट`
            : `${centre.stock} reported units`;
      parts.push(
        stock,
        hindi
          ? { recent: 'पिछले 24 घंटों की रिपोर्ट', old: 'पुरानी रिपोर्ट', unknown: 'रिपोर्ट का समय पता नहीं है' }[
              centre.freshness
            ]
          : freshness[centre.freshness],
      );
    }
    if (plan.task !== 'stock' && source === 'live' && centre.phone) {
      const digits = centre.phone.replace(/\D/g, '').split('').join(' ');
      parts.push(hindi ? `फ़ोन नंबर ${digits}` : `Phone ${digits}`);
    }
    return parts.filter(Boolean).join(', ') + (hindi ? '।' : '.');
  });
  const note =
    source === 'demo'
      ? hindi
        ? 'यह काल्पनिक डेमो है।'
        : 'Fictional demo data.'
      : plan.task === 'stock'
        ? hindi
          ? 'स्टॉक की पुष्टि ब्लड सेंटर से करें।'
          : 'Confirm stock with the blood centre.'
        : '';
  const preview = count > 3 ? (hindi ? 'पहले तीन नतीजे सुनिए।' : 'Here are the first three.') : '';
  return [note, summary, preview, ...details].filter(Boolean).join(' ');
}
import sanscript from '@indic-transliteration/sanscript';
import { interfaceLanguage, regional, speechLocale } from './voice-languages.mjs';
export { speechLocale };

/** @param {string} language */
export function retryReply(language) {
  language = interfaceLanguage(language);
  return (
    regional[language]?.error ||
    (language === 'en'
      ? 'Your request could not be completed. Please try again.'
      : 'अभी जवाब नहीं मिला इसलिए कृपया फिर से कोशिश करें।')
  );
}
