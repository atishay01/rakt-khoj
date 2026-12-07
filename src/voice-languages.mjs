/** @import { MissingField, VoiceLanguage } from './types.ts' */

// Each option has the Ninada voice model it speaks with (null when none exists), the BCP 47
// tag for the lang attribute and dates, the device voice languages to try in order when there
// is no Ninada voice, and flags for right-to-left scripts and translations awaiting review.
/** @type {VoiceLanguage[]} */
const ninada = [
  ['en', 'English', 'English'],
  ['hi', 'हिन्दी', 'Hindi'],
  ['hinglish', 'हिंग्लिश', 'Hinglish'],
  ['bn', 'বাংলা', 'Bengali'],
  ['gu', 'ગુજરાતી', 'Gujarati'],
  ['kn', 'ಕನ್ನಡ', 'Kannada'],
  ['ml', 'മലയാളം', 'Malayalam'],
  ['mr', 'मराठी', 'Marathi'],
  ['or', 'ଓଡ଼ିଆ', 'Odia'],
  ['pa', 'ਪੰਜਾਬੀ', 'Punjabi'],
  ['ta', 'தமிழ்', 'Tamil'],
  ['te', 'తెలుగు', 'Telugu'],
  ['sa', 'संस्कृतम्', 'Sanskrit'],
].map(([id, label, name]) => {
  const model = id === 'hinglish' ? 'hi' : id;
  return { id, label, name, model, locale: `${model}-IN`, voices: [`${model}-IN`], rtl: false, beta: false };
});

// The remaining Eighth Schedule languages. Ninada has no voice for them, so replies use the
// device's own speech voices. Devanagari languages fall back to a Hindi voice, which can read
// the script. An empty list means no device voice can read the script.
/** @type {VoiceLanguage[]} */
const deviceVoice = /** @type {[string, string, string, string, string[], boolean?][]} */ ([
  ['as', 'অসমীয়া', 'Assamese', 'as-IN', ['as-IN', 'bn-IN']],
  ['doi', 'डोगरी', 'Dogri', 'doi-IN', ['hi-IN']],
  ['kok', 'कोंकणी', 'Konkani', 'kok-IN', ['kok-IN', 'hi-IN']],
  ['mai', 'मैथिली', 'Maithili', 'mai-IN', ['mai-IN', 'hi-IN']],
  ['ne', 'नेपाली', 'Nepali', 'ne-IN', ['ne-NP', 'ne-IN', 'hi-IN']],
  ['sd', 'सिन्धी', 'Sindhi', 'sd-Deva-IN', ['sd-IN', 'hi-IN']],
  ['ur', 'اردو', 'Urdu', 'ur-IN', ['ur-IN', 'ur-PK'], true],
]).map(([id, label, name, locale, voices, rtl = false]) => ({
  id,
  label,
  name,
  model: null,
  locale,
  voices,
  rtl,
  beta: true,
  translated: true,
}));

// People can choose these and dictate or type in them, and the server understands what they say.
// The screen and replies stay in English until a native translator supplies the interface text,
// because wording that has not been checked could mislead someone looking for blood.
/** @type {VoiceLanguage[]} */
const dictationOnly = /** @type {[string, string, string, string, boolean?][]} */ ([
  ['brx', 'बड़ो', 'Bodo', 'brx-IN'],
  ['ks', 'کٲشُر', 'Kashmiri', 'ks-Arab-IN', true],
  ['mni', 'ꯃꯩꯇꯩꯂꯣꯟ', 'Manipuri', 'mni-Mtei-IN'],
  ['sat', 'ᱥᱟᱱᱛᱟᱲᱤ', 'Santali', 'sat-Olck-IN'],
]).map(([id, label, name, locale, rtl = false]) => ({
  id,
  label,
  name,
  model: null,
  locale,
  voices: ['en-IN'],
  rtl,
  beta: true,
  translated: false,
}));

export const voiceLanguages = [...ninada, ...deviceVoice, ...dictationOnly];
/** @type {Record<string, VoiceLanguage>} */
export const languageById = Object.fromEntries(voiceLanguages.map((item) => [item.id, item]));
/** @param {string} language */
export const speechLocale = (language) => languageById[language]?.locale || 'en-IN';
// Interface and replies are English for languages that have no translation yet.
/** @param {string} language */
export const isTranslated = (language) => languageById[language]?.translated !== false;
/** @param {string} language */
export const interfaceLocale = (language) => (isTranslated(language) ? speechLocale(language) : 'en-IN');
/** @param {string} language */
export const interfaceLanguage = (language) => (isTranslated(language) ? language : 'en');
/** @type {MissingField[]} */
const fields = ['state', 'district', 'group', 'component'];

/**
 * Spoken reply text for a language without hand-written replies in replies.mjs.
 * @typedef {object} RegionalProfile
 * @property {string} script The sanscript scheme for the language's script.
 * @property {Record<MissingField, string>} questions
 * @property {string} confirm The spoken command that starts a search.
 * @property {string} read The spoken command that reads the results.
 * @property {string} location
 * @property {string} directory
 * @property {string} camps
 * @property {string} date
 * @property {string} units
 * @property {string} government
 * @property {string} stock
 * @property {string} unknown
 * @property {string} old
 * @property {string} recent
 * @property {string} phone
 * @property {string} results
 * @property {string} firstThree
 * @property {string} demo
 * @property {string} checkStock
 * @property {string} check The spoken request to confirm.
 * @property {string} error
 * @property {string[]} digits The words for 0 to 9.
 */

/**
 * @param {string} script
 * @param {string[]} prompts
 * @param {string[]} commands
 * @param {string} labels
 * @param {string[]} messages
 * @param {string} digits
 * @returns {RegionalProfile}
 */
function profile(script, prompts, commands, labels, messages, digits) {
  const [confirm, read] = commands;
  const [
    location,
    directory,
    camps,
    date,
    units,
    government,
    stock,
    unknown,
    old,
    recent,
    phone,
    results,
    firstThree,
    demo,
    checkStock,
  ] = labels.split('|');
  return {
    script,
    questions: /** @type {Record<MissingField, string>} */ (
      Object.fromEntries(fields.map((field, index) => [field, prompts[index]]))
    ),
    confirm,
    read,
    location,
    directory,
    camps,
    date,
    units,
    government,
    stock,
    unknown,
    old,
    recent,
    phone,
    results,
    firstThree,
    demo,
    checkStock,
    check: messages[0],
    error: messages[1],
    digits: digits.split(' '),
  };
}

// Kept as written so the generated block below can be regenerated without a formatting diff.
/** @type {Record<string, RegionalProfile>} */
// prettier-ignore
export const regional = {
  bn: profile('bengali',
    ['কোন রাজ্যে খুঁজব?', 'কোন জেলায় খুঁজব?', 'রক্তের গ্রুপ কী? পজিটিভ না নেগেটিভ?', 'ডাক্তার রক্তের কোন উপাদান লিখেছেন?'],
    ['খোঁজ শুরু করো', 'ফলাফল পড়ো'],
    'স্থান|রক্তকেন্দ্রের যোগাযোগ|রক্তদান শিবির|তারিখ|ইউনিট|শুধু সরকারি কেন্দ্র|রিপোর্টে মজুত|মজুত অজানা|পুরোনো রিপোর্ট|গত চব্বিশ ঘণ্টার রিপোর্ট|ফোন নম্বর|ফলাফল|প্রথম তিনটি ফলাফল|এটি একটি কাল্পনিক ডেমো|রক্তকেন্দ্র থেকে মজুত নিশ্চিত করুন',
    ['তথ্য ঠিক থাকলে বলুন, খোঁজ শুরু করো।', 'অনুরোধটি সম্পূর্ণ হয়নি। আবার চেষ্টা করুন।'],
    'শূন্য এক দুই তিন চার পাঁচ ছয় সাত আট নয়'),
  gu: profile('gujarati',
    ['કયા રાજ્યમાં શોધવું?', 'કયા જિલ્લામાં શોધવું?', 'બ્લડ ગ્રુપ કયું છે? પોઝિટિવ કે નેગેટિવ?', 'ડૉક્ટરે લોહીનો કયો ઘટક લખ્યો છે?'],
    ['શોધ શરૂ કરો', 'પરિણામો વાંચો'],
    'સ્થળ|બ્લડ સેન્ટરના સંપર્ક|રક્તદાન શિબિર|તારીખ|યુનિટ|ફક્ત સરકારી કેન્દ્રો|રિપોર્ટમાં જથ્થો|જથ્થો અજ્ઞાત છે|જૂનો રિપોર્ટ|છેલ્લા ચોવીસ કલાકનો રિપોર્ટ|ફોન નંબર|પરિણામો|પ્રથમ ત્રણ પરિણામો|આ કાલ્પનિક ડેમો છે|બ્લડ સેન્ટર સાથે જથ્થાની ખાતરી કરો',
    ['વિગતો સાચી હોય તો કહો, શોધ શરૂ કરો.', 'વિનંતી પૂર્ણ થઈ નથી. ફરી પ્રયાસ કરો.'],
    'શૂન્ય એક બે ત્રણ ચાર પાંચ છ સાત આઠ નવ'),
  kn: profile('kannada',
    ['ಯಾವ ರಾಜ್ಯದಲ್ಲಿ ಹುಡುಕಬೇಕು?', 'ಯಾವ ಜಿಲ್ಲೆಯಲ್ಲಿ ಹುಡುಕಬೇಕು?', 'ರಕ್ತದ ಗುಂಪು ಯಾವುದು? ಪಾಸಿಟಿವ್ ಅಥವಾ ನೆಗಟಿವ್?', 'ವೈದ್ಯರು ಯಾವ ರಕ್ತದ ಘಟಕವನ್ನು ಸೂಚಿಸಿದ್ದಾರೆ?'],
    ['ಹುಡುಕಾಟ ಆರಂಭಿಸಿ', 'ಫಲಿತಾಂಶ ಓದಿ'],
    'ಸ್ಥಳ|ರಕ್ತ ಕೇಂದ್ರದ ಸಂಪರ್ಕ|ರಕ್ತದಾನ ಶಿಬಿರ|ದಿನಾಂಕ|ಯೂನಿಟ್|ಸರ್ಕಾರಿ ಕೇಂದ್ರಗಳು ಮಾತ್ರ|ವರದಿಯಲ್ಲಿರುವ ದಾಸ್ತಾನು|ದಾಸ್ತಾನು ತಿಳಿದಿಲ್ಲ|ಹಳೆಯ ವರದಿ|ಕಳೆದ ಇಪ್ಪತ್ತನಾಲ್ಕು ಗಂಟೆಯ ವರದಿ|ಫೋನ್ ಸಂಖ್ಯೆ|ಫಲಿತಾಂಶಗಳು|ಮೊದಲ ಮೂರು ಫಲಿತಾಂಶಗಳು|ಇದು ಕಾಲ್ಪನಿಕ ಡೆಮೋ|ರಕ್ತ ಕೇಂದ್ರದಲ್ಲಿ ದಾಸ್ತಾನು ಖಚಿತಪಡಿಸಿಕೊಳ್ಳಿ',
    ['ವಿವರ ಸರಿಯಾಗಿದ್ದರೆ ಹೇಳಿ, ಹುಡುಕಾಟ ಆರಂಭಿಸಿ.', 'ವಿನಂತಿ ಪೂರ್ಣಗೊಳ್ಳಲಿಲ್ಲ. ಮತ್ತೆ ಪ್ರಯತ್ನಿಸಿ.'],
    'ಸೊನ್ನೆ ಒಂದು ಎರಡು ಮೂರು ನಾಲ್ಕು ಐದು ಆರು ಏಳು ಎಂಟು ಒಂಬತ್ತು'),
  ml: profile('malayalam',
    ['ഏത് സംസ്ഥാനത്ത് തിരയണം?', 'ഏത് ജില്ലയിൽ തിരയണം?', 'രക്തഗ്രൂപ്പ് ഏതാണ്? പോസിറ്റീവോ നെഗറ്റീവോ?', 'ഡോക്ടർ നിർദേശിച്ച രക്തഘടകം ഏതാണ്?'],
    ['തിരച്ചിൽ തുടങ്ങൂ', 'ഫലം വായിക്കൂ'],
    'സ്ഥലം|രക്തകേന്ദ്രത്തിന്റെ ബന്ധപ്പെടാനുള്ള വിവരം|രക്തദാന ക്യാമ്പ്|തീയതി|യൂണിറ്റ്|സർക്കാർ കേന്ദ്രങ്ങൾ മാത്രം|റിപ്പോർട്ടിലെ സ്റ്റോക്ക്|സ്റ്റോക്ക് അറിയില്ല|പഴയ റിപ്പോർട്ട്|കഴിഞ്ഞ ഇരുപത്തിനാല് മണിക്കൂറിലെ റിപ്പോർട്ട്|ഫോൺ നമ്പർ|ഫലങ്ങൾ|ആദ്യ മൂന്ന് ഫലങ്ങൾ|ഇത് ഒരു സാങ്കൽപ്പിക ഡെമോ ആണ്|രക്തകേന്ദ്രവുമായി സ്റ്റോക്ക് സ്ഥിരീകരിക്കുക',
    ['വിവരങ്ങൾ ശരിയാണെങ്കിൽ പറയൂ, തിരച്ചിൽ തുടങ്ങൂ.', 'അപേക്ഷ പൂർത്തിയായില്ല. വീണ്ടും ശ്രമിക്കൂ.'],
    'പൂജ്യം ഒന്ന് രണ്ട് മൂന്ന് നാല് അഞ്ച് ആറ് ഏഴ് എട്ട് ഒമ്പത്'),
  mr: profile('devanagari',
    ['कोणत्या राज्यात शोधायचे?', 'कोणत्या जिल्ह्यात शोधायचे?', 'रक्तगट कोणता? पॉझिटिव्ह की निगेटिव्ह?', 'डॉक्टरांनी कोणता रक्तघटक लिहिला आहे?'],
    ['शोध सुरू करा', 'निकाल वाचा'],
    'ठिकाण|रक्तकेंद्रांचा संपर्क|रक्तदान शिबिर|तारीख|युनिट|फक्त सरकारी केंद्रे|अहवालातील साठा|साठा माहीत नाही|जुना अहवाल|गेल्या चोवीस तासांचा अहवाल|फोन क्रमांक|निकाल|पहिले तीन निकाल|हा काल्पनिक डेमो आहे|रक्तकेंद्राशी साठ्याची खात्री करा',
    ['तपशील योग्य असल्यास म्हणा, शोध सुरू करा.', 'विनंती पूर्ण झाली नाही. पुन्हा प्रयत्न करा.'],
    'शून्य एक दोन तीन चार पाच सहा सात आठ नऊ'),
  or: profile('oriya',
    ['କେଉଁ ରାଜ୍ୟରେ ଖୋଜିବା?', 'କେଉଁ ଜିଲ୍ଲାରେ ଖୋଜିବା?', 'ରକ୍ତ ଗ୍ରୁପ କଣ? ପଜିଟିଭ୍ ନା ନେଗେଟିଭ୍?', 'ଡାକ୍ତର କେଉଁ ରକ୍ତ ଉପାଦାନ ଲେଖିଛନ୍ତି?'],
    ['ଖୋଜା ଆରମ୍ଭ କରନ୍ତୁ', 'ଫଳାଫଳ ପଢ଼ନ୍ତୁ'],
    'ସ୍ଥାନ|ରକ୍ତ କେନ୍ଦ୍ରର ଯୋଗାଯୋଗ|ରକ୍ତଦାନ ଶିବିର|ତାରିଖ|ୟୁନିଟ୍|କେବଳ ସରକାରୀ କେନ୍ଦ୍ର|ରିପୋର୍ଟରେ ମହଜୁଦ|ମହଜୁଦ ଜଣା ନାହିଁ|ପୁରୁଣା ରିପୋର୍ଟ|ଗତ ଚବିଶ ଘଣ୍ଟାର ରିପୋର୍ଟ|ଫୋନ୍ ନମ୍ବର|ଫଳାଫଳ|ପ୍ରଥମ ତିନିଟି ଫଳାଫଳ|ଏହା କାଳ୍ପନିକ ଡେମୋ|ରକ୍ତ କେନ୍ଦ୍ର ସହ ମହଜୁଦ ନିଶ୍ଚିତ କରନ୍ତୁ',
    ['ତଥ୍ୟ ଠିକ୍ ଥିଲେ କୁହନ୍ତୁ, ଖୋଜା ଆରମ୍ଭ କରନ୍ତୁ।', 'ଅନୁରୋଧ ପୂରଣ ହୋଇନି। ପୁଣି ଚେଷ୍ଟା କରନ୍ତୁ।'],
    'ଶୂନ ଏକ ଦୁଇ ତିନି ଚାରି ପାଞ୍ଚ ଛଅ ସାତ ଆଠ ନଅ'),
  pa: profile('gurmukhi',
    ['ਕਿਹੜੇ ਸੂਬੇ ਵਿੱਚ ਲੱਭਣਾ ਹੈ?', 'ਕਿਹੜੇ ਜ਼ਿਲ੍ਹੇ ਵਿੱਚ ਲੱਭਣਾ ਹੈ?', 'ਬਲੱਡ ਗਰੁੱਪ ਕਿਹੜਾ ਹੈ? ਪਾਜ਼ਿਟਿਵ ਜਾਂ ਨੈਗੇਟਿਵ?', 'ਡਾਕਟਰ ਨੇ ਖ਼ੂਨ ਦਾ ਕਿਹੜਾ ਭਾਗ ਲਿਖਿਆ ਹੈ?'],
    ['ਖੋਜ ਸ਼ੁਰੂ ਕਰੋ', 'ਨਤੀਜੇ ਪੜ੍ਹੋ'],
    'ਥਾਂ|ਬਲੱਡ ਸੈਂਟਰਾਂ ਦੇ ਸੰਪਰਕ|ਖ਼ੂਨਦਾਨ ਕੈਂਪ|ਮਿਤੀ|ਯੂਨਿਟ|ਸਿਰਫ਼ ਸਰਕਾਰੀ ਸੈਂਟਰ|ਰਿਪੋਰਟ ਵਿੱਚ ਸਟਾਕ|ਸਟਾਕ ਦਾ ਪਤਾ ਨਹੀਂ|ਪੁਰਾਣੀ ਰਿਪੋਰਟ|ਪਿਛਲੇ ਚੌਵੀ ਘੰਟਿਆਂ ਦੀ ਰਿਪੋਰਟ|ਫ਼ੋਨ ਨੰਬਰ|ਨਤੀਜੇ|ਪਹਿਲੇ ਤਿੰਨ ਨਤੀਜੇ|ਇਹ ਕਾਲਪਨਿਕ ਡੈਮੋ ਹੈ|ਬਲੱਡ ਸੈਂਟਰ ਤੋਂ ਸਟਾਕ ਦੀ ਪੁਸ਼ਟੀ ਕਰੋ',
    ['ਜੇ ਵੇਰਵਾ ਸਹੀ ਹੈ ਤਾਂ ਕਹੋ, ਖੋਜ ਸ਼ੁਰੂ ਕਰੋ।', 'ਬੇਨਤੀ ਪੂਰੀ ਨਹੀਂ ਹੋਈ। ਫੇਰ ਕੋਸ਼ਿਸ਼ ਕਰੋ।'],
    'ਸਿਫ਼ਰ ਇੱਕ ਦੋ ਤਿੰਨ ਚਾਰ ਪੰਜ ਛੇ ਸੱਤ ਅੱਠ ਨੌਂ'),
  ta: profile('tamil',
    ['எந்த மாநிலத்தில் தேட வேண்டும்?', 'எந்த மாவட்டத்தில் தேட வேண்டும்?', 'இரத்த வகை என்ன? பாசிட்டிவா அல்லது நெகட்டிவா?', 'மருத்துவர் எந்த இரத்தக் கூறைக் குறிப்பிட்டுள்ளார்?'],
    ['தேடலைத் தொடங்கு', 'முடிவுகளை வாசி'],
    'இடம்|இரத்த மையத் தொடர்பு|இரத்த தான முகாம்|தேதி|யூனிட்|அரசு மையங்கள் மட்டும்|அறிக்கையில் உள்ள இருப்பு|இருப்பு தெரியவில்லை|பழைய அறிக்கை|கடந்த இருபத்து நான்கு மணி நேர அறிக்கை|தொலைபேசி எண்|முடிவுகள்|முதல் மூன்று முடிவுகள்|இது கற்பனை விளக்கம்|இரத்த மையத்திடம் இருப்பை உறுதி செய்யவும்',
    ['விவரங்கள் சரியாக இருந்தால், தேடலைத் தொடங்கு என்று சொல்லுங்கள்.', 'கோரிக்கை நிறைவேறவில்லை. மீண்டும் முயற்சி செய்யுங்கள்.'],
    'பூஜ்ஜியம் ஒன்று இரண்டு மூன்று நான்கு ஐந்து ஆறு ஏழு எட்டு ஒன்பது'),
  te: profile('telugu',
    ['ఏ రాష్ట్రంలో వెతకాలి?', 'ఏ జిల్లాలో వెతకాలి?', 'రక్త గ్రూపు ఏది? పాజిటివా లేదా నెగటివా?', 'వైద్యుడు ఏ రక్త భాగాన్ని సూచించారు?'],
    ['వెతకడం మొదలు పెట్టు', 'ఫలితాలు చదువు'],
    'ప్రాంతం|రక్త కేంద్రాల సంప్రదింపు|రక్తదాన శిబిరం|తేదీ|యూనిట్లు|ప్రభుత్వ కేంద్రాలు మాత్రమే|నివేదికలోని నిల్వ|నిల్వ వివరాలు లేవు|పాత నివేదిక|గత ఇరవై నాలుగు గంటల నివేదిక|ఫోన్ నంబర్|ఫలితాలు|మొదటి మూడు ఫలితాలు|ఇది కల్పిత డెమో|నిల్వను రక్త కేంద్రంతో నిర్ధారించుకోండి',
    ['వివరాలు సరైతే, వెతకడం మొదలు పెట్టు అని చెప్పండి.', 'అభ్యర్థన పూర్తి కాలేదు. మళ్లీ ప్రయత్నించండి.'],
    'సున్నా ఒకటి రెండు మూడు నాలుగు ఐదు ఆరు ఏడు ఎనిమిది తొమ్మిది'),
  sa: profile('devanagari',
    ['कस्मिन् राज्ये अन्वेषणं कुर्मः?', 'कस्मिन् जनपदे अन्वेषणं कुर्मः?', 'रक्तवर्गः कः? पॉज़िटिव् उत नेगेटिव्?', 'चिकित्सकेन कः रक्तांशः निर्दिष्टः?'],
    ['अन्वेषणं आरभत', 'परिणामान् पठत'],
    'स्थानम्|रक्तकेन्द्रसम्पर्कः|रक्तदानशिबिरम्|दिनाङ्कः|एककानि|केवलं सर्वकारीयकेन्द्राणि|प्रतिवेदितः रक्तसञ्चयः|रक्तसञ्चयः अज्ञातः|पुरातनं प्रतिवेदनम्|गतचतुर्विंशतिघण्टानां प्रतिवेदनम्|दूरभाषसङ्ख्या|परिणामाः|प्रथमाः त्रयः परिणामाः|इदं काल्पनिकम् उदाहरणम्|रक्तकेन्द्रे रक्तसञ्चयं निश्चिनुत',
    ['विवरणं सम्यक् चेत् वदत, अन्वेषणं आरभत।', 'अनुरोधः पूर्णः न अभवत्। पुनः प्रयतध्वम्।'],
    'शून्यम् एकम् द्वे त्रीणि चत्वारि पञ्च षट् सप्त अष्ट नव'),
  // generated:start (translations for languages without a Ninada voice)
  as: profile("latin",
    ["কোন ৰাজ্যত সন্ধান কৰিম?", "কোন জিলাত সন্ধান কৰিম?", "তেজৰ গোট কি? পজিটিভ নে নেগেটিভ?", "চিকিৎসকে তেজৰ কোন উপাদান লিখিছে?"],
    ["সন্ধান আৰম্ভ কৰক", "ফলাফল পঢ়ক"],
    "স্থান|তেজ কেন্দ্ৰৰ যোগাযোগ|ৰক্তদান শিবিৰ|তাৰিখ|ইউনিট|চৰকাৰী কেন্দ্ৰ কেৱল|প্ৰতিবেদনত মজুত|মজুত অজ্ঞাত|পুৰণি প্ৰতিবেদন|যোৱা চব্বিশ ঘণ্টাৰ প্ৰতিবেদন|ফোন নম্বৰ|ফলাফল|প্ৰথম তিনিটা ফলাফল|এইটো এটা কাল্পনিক ডেম’|তেজ কেন্দ্ৰৰ লগত মজুত নিশ্চিত কৰক",
    ["তথ্য শুদ্ধ হ’লে কওক, সন্ধান আৰম্ভ কৰক।", "অনুৰোধ সম্পূৰ্ণ নহ’ল। পুনৰ চেষ্টা কৰক।"],
    "শূন্য এক দুই তিনি চাৰি পাঁচ ছয় সাত আঠ ন"),
  doi: profile("devanagari",
    ["कुस राज्य च खोजचै?", "कुस जिले च खोजचै?", "खून दा ग्रुप कीह् ऐ? पॉज़िटिव जां निगेटिव?", "डाक्टर ने खून दा कुन हिस्सा लिखेआ ऐ?"],
    ["खोज शुरू करो", "नतीजे पढ़ो"],
    "थाह्र|खून केंदरें दे संपर्क|रक्तदान शिविर|तरीक|यूनिट|सिर्फ सरकारी केंदर|रिपोर्ट च भंडार|भंडार पता नेईं|पुराना रिपोर्ट|पिछले चौबी घंटें दा रिपोर्ट|फोन नंबर|नतीजे|पैह्ले त्रै नतीजे|एह् इक कथित डेमो ऐ|खून केंदर कोला भंडार पक्का करो",
    ["ब्योरा ठीक ऐ तां बोलो, खोज शुरू करो।", "दरखास्त पूरी नेईं होई। फी कोशश करो।"],
    "सिफर इक दो त्रै चार पंज छे सत्त अट्ठ नौं"),
  kok: profile("devanagari",
    ["खंयच्या राज्यांत सोदूंक?", "खंयच्या जिल्ह्यांत सोदूंक?", "रगत गट कितलो? पॉझिटिव्ह वा निगेटिव्ह?", "दोतोरान रगताचो खंयचो घटक बरयला?"],
    ["सोद सुरू करात", "निकाल वाचात"],
    "थळ|रगत केंद्रांचो संपर्क|रक्तदान शिबीर|तारीख|युनिट|फकत सरकारी केंद्रां|अहवालांतलो साठो|साठो म्हायत ना|पोरणो अहवाल|फाटल्या चोवीस वरांचो अहवाल|फोन नंबर|निकाल|पयले तीन निकाल|हें एक काल्पनीक डेमो|रगत केंद्राकडेन साठो खात्री करात",
    ["तपशील बरोबर आसल्यार सांगात, सोद सुरू करात.", "विनंती पुराय जाली ना. परत यत्न करात."],
    "शून्य एक दोन तीन चार पांच सा सात आठ नव"),
  mai: profile("devanagari",
    ["कोन राज्य मे खोजी?", "कोन जिला मे खोजी?", "रक्त समूह की अछि? पॉजिटिव वा निगेटिव?", "चिकित्सक रक्तक कोन घटक लिखने छथि?"],
    ["खोज शुरू करू", "परिणाम पढ़ू"],
    "स्थान|रक्त केंद्रक संपर्क|रक्तदान शिविर|तिथि|यूनिट|मात्र सरकारी केंद्र|रिपोर्ट मे भंडार|भंडार अज्ञात|पुरान रिपोर्ट|पछिला चौबीस घंटाक रिपोर्ट|फोन नंबर|परिणाम|पहिल तीन परिणाम|ई एकटा काल्पनिक डेमो अछि|रक्त केंद्रसँ भंडारक पुष्टि करू",
    ["विवरण ठीक अछि तँ कहू, खोज शुरू करू।", "अनुरोध पूरा नहि भेल। फेर प्रयास करू।"],
    "शून्य एक दू तीन चारि पाँच छ सात आठ नौ"),
  ne: profile("devanagari",
    ["कुन राज्यमा खोज्ने?", "कुन जिल्लामा खोज्ने?", "रक्त समूह के हो? पोजिटिभ कि नेगेटिभ?", "डाक्टरले रगतको कुन अवयव लेख्नुभएको छ?"],
    ["खोज सुरु गर्नुहोस्", "नतिजा पढ्नुहोस्"],
    "स्थान|रक्त केन्द्रको सम्पर्क|रक्तदान शिविर|मिति|इकाइ|सरकारी केन्द्र मात्र|रिपोर्टमा भण्डार|भण्डार थाहा छैन|पुरानो रिपोर्ट|पछिल्लो चौबीस घण्टाको रिपोर्ट|फोन नम्बर|नतिजा|पहिलो तीन नतिजा|यो काल्पनिक डेमो हो|रक्त केन्द्रसँग भण्डार पुष्टि गर्नुहोस्",
    ["विवरण ठीक भए भन्नुहोस्, खोज सुरु गर्नुहोस्।", "अनुरोध पूरा भएन। फेरि प्रयास गर्नुहोस्।"],
    "शून्य एक दुई तीन चार पाँच छ सात आठ नौ"),
  sd: profile("devanagari",
    ["कहिड़ी रियासत में खोजियां?", "कहिड़े ज़िले में खोजियां?", "ख़ून जो ग्रुप छा आहे? पॉज़िटिव या निगेटिव?", "डॉक्टर ख़ून जो कहिड़ो हिस्सो लिखियो आहे?"],
    ["खोज शुरू करियो", "नतीजा पढ़ो"],
    "जॻह|ख़ून केंद्रनि जा संपर्क|रक्तदान शिविर|तारीख़|यूनिट|सिर्फ़ सरकारी केंद्र|रिपोर्ट में भंडार|भंडार अणजाण आहे|पुरानी रिपोर्ट|पिछिले चौवीह कलाकनि जी रिपोर्ट|फ़ोन नंबर|नतीजा|पहिरीं टे नतीजा|हीउ हिकु फ़र्ज़ी डेमो आहे|ख़ून केंद्र सां भंडार जी पुख़्तगी करियो",
    ["तफ़्सील सही आहिनि त चओ, खोज शुरू करियो।", "दरख़्वास्त पूरी कोन थी। फिरी कोशिश करियो।"],
    "सिफ़र हिकु बे टे चार पंज छह सत अठ नव"),
  ur: profile("latin",
    ["کس ریاست میں تلاش کریں؟", "کس ضلع میں تلاش کریں؟", "بلڈ گروپ کیا ہے؟ پازیٹو یا نیگیٹو؟", "ڈاکٹر نے خون کا کون سا جزو لکھا ہے؟"],
    ["تلاش شروع کریں", "نتائج پڑھیں"],
    "مقام|بلڈ سینٹر کے رابطے|خون عطیہ کیمپ|تاریخ|یونٹ|صرف سرکاری سینٹر|رپورٹ میں اسٹاک|اسٹاک معلوم نہیں|پرانی رپورٹ|پچھلے چوبیس گھنٹوں کی رپورٹ|فون نمبر|نتائج|پہلے تین نتائج|یہ ایک فرضی ڈیمو ہے|بلڈ سینٹر سے اسٹاک کی تصدیق کریں",
    ["اگر تفصیلات درست ہیں تو کہیں، تلاش شروع کریں۔", "درخواست مکمل نہیں ہوئی۔ دوبارہ کوشش کریں۔"],
    "صفر ایک دو تین چار پانچ چھ سات آٹھ نو"),
  // generated:end
};

/** @param {string} text */
const normalizeCommand = (text) =>
  text
    .normalize('NFC')
    .trim()
    .replace(/^[“"‘']+|[.!?,।॥۔؟،᱾꯫”"’']+$/gu, '')
    .trim()
    .replace(/\s+/gu, ' ')
    .toLowerCase();
const confirmEnglish = /^(confirm (the )?search|search now)$/u;
const confirmRomanHindi =
  /^(?:khoj|search) (?:(?:shuru|shuroo),? )?(?:karo|kare|karen|karein|kariye|kijiye|kar do)(?: please)?$/u;
const confirmHindi = /^(?:खोज (?:शुरू|शुरु) |(?:सर्च|खोज) )(?:करो|करे|करें|करिए|करिये|कीजिए|कीजिये|कर दो)$/u;

/**
 * A spoken or typed command the app handles itself, without asking the server.
 * @param {string} text
 * @param {string} language
 * @returns {'confirm' | 'results' | null}
 */
export function localCommand(text, language) {
  const command = normalizeCommand(text);
  const profile = regional[language];
  if (profile && command === normalizeCommand(profile.confirm)) return 'confirm';
  if (confirmEnglish.test(command) || confirmRomanHindi.test(command) || confirmHindi.test(command)) return 'confirm';
  if (profile && command === normalizeCommand(profile.read)) return 'results';
  return null;
}
