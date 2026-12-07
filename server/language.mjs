const supported = ['en', 'hi', 'hinglish'];
const devanagari = /\p{Script=Devanagari}/u;
const hindiWords =
  /\b(?:mein|mujhe|chahiye|dikhao|batao|dhoondho|dhundho|karo|kijiye|wahan|yahan|kahan|kaun|kitne|aaj|kal)\b/i;
const englishTerms =
  /\b(?:blood|cent(?:re|er)s?|phone|numbers?|stock|camps?|district|platelets?|find|search|show|results?|weekend|government)\b/i;
const englishPhrases =
  /\b(?:find|show|look for|look up|i need|i want|where|please|what about|instead|only|next seven days)\b/i;
const neutral = /^(?:prbc|rbc|ffp|sdp|ab|oh|[abo])(?:\s*(?:positive|negative|[-+]))?[.\s]*$/i;

// In Bengali-Assamese and Odia script the letter said for blood group O is also the word "and".
// Before "positive" or "negative" it can only mean the blood group.
const spokenO = /(?<![\p{L}\p{M}])(?:ও(?=\s*(?:পজিটিভ|পজেটিভ|নেগেটিভ|নিগেটিভ))|ଓ(?=\s*(?:ପଜିଟିଭ|ପଜେଟିଭ|ନେଗେଟିଭ)))/gu;

/** @param {string} text */
export function normalizeDictation(text) {
  return text
    .replace(spokenO, 'O')
    .replace(/उत्तर गोंय/gu, ' North Goa ')
    .replace(/दक्षिण गोंय/gu, ' South Goa ')
    .replace(
      /சண்டிகார்|சண்டிகர்|சண்டிகட்|చండీగఢ్|చండీగఢ్‌|ಚಂಡೀಗಢ|ചണ്ഡീഗഢ്|চণ্ডীগড়|ચંડીગઢ|ਚੰਡੀਗੜ੍ਹ|ଚଣ୍ଡିଗଡ଼|चंडीगढ़|चंदीगड|چندی گڑھ|چنڈی گڑھ/gu,
      ' Chandigarh ',
    )
    .replace(/புது தில்லி|புது டெல்லி|नई दिल्ली|नवी दिल्ली|نئی دہلی/gu, ' New Delhi ')
    .replace(/டெல்லி|தில்லி|దిల్లీ|ದೆಹಲಿ|ഡൽഹി|দিল্লি|દિલ્હી|ਦਿੱਲੀ|ଦିଲ୍ଲୀ|দিল্লী|دہلی|دلی|दिल्ली/gu, ' Delhi ');
}

/**
 * The language for replies: en, hi or hinglish.
 * @param {string} text The dictation.
 * @param {unknown} detected What the model thought the dictation's language was.
 * @param {unknown} previous The language the visitor chose.
 */
export function replyLanguage(text, detected, previous) {
  const fallback = typeof previous === 'string' && supported.includes(previous) ? previous : 'en';
  if (neutral.test(text.trim())) return fallback;
  if (devanagari.test(text)) {
    return detected === 'hinglish' || englishTerms.test(text) ? 'hinglish' : 'hi';
  }
  if (hindiWords.test(text)) return englishTerms.test(text) ? 'hinglish' : 'hi';
  if (englishPhrases.test(text)) return 'en';
  return typeof detected === 'string' && supported.includes(detected) ? detected : fallback;
}
