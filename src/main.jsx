import { useEffect, useRef, useState } from 'react';
import { createRoot } from 'react-dom/client';
import {
  ArrowLeft, ArrowRight, ArrowUpRight, AudioLines, CalendarDays, Check, ChevronDown, CircleAlert, Clock3, Download, Droplet,
  Info, Languages, LoaderCircle, MapPin, Mic, Navigation, Phone, RotateCcw, Search, Square, Volume2, VolumeX, WifiOff,
} from 'lucide-react';
import '@fontsource-variable/inter-tight';
import '@fontsource/noto-sans-ol-chiki';
import '@fontsource/noto-sans-meetei-mayek';
import './styles.css';
import { bloodLabel, confirmationCue, dateRange, formatDate, locationLabel, normalizeVoiceText, readRequest, readResults, retryReply, speechLocale } from './replies.mjs';
import { interfaceLanguage, interfaceLocale, isTranslated, languageById, localCommand, regional, voiceLanguages } from './voice-languages.mjs';
import { pickVoice } from './device-voice.mjs';
import { createVoicePlayer } from './ninada-player.mjs';
import { uiText } from './ui-language.mjs';
import { joinDraft } from './speech-input.mjs';
import { useSpeechInput } from './use-speech-input.mjs';
import { forgetResult, loadResult, saveResult } from './saved-results.mjs';
import { initialLowData, rememberLowData } from './low-data.mjs';
import { freshestStock } from './stock-fallback.mjs';

const voicePreference = 'rakt-khoj.voice-language';
function savedLanguage() {
  try {
    const id = localStorage.getItem(voicePreference);
    return Object.hasOwn(languageById, id) ? id : null;
  } catch { return null; }
}

function VoicePicker({ open, current, choose, dismiss, lowData, setLowData, t }) {
  const dialog = useRef(null);
  useEffect(() => {
    const element = dialog.current;
    if (open && !element.open) element.showModal();
    if (!open && element.open) element.close();
  }, [open]);
  return <dialog ref={dialog} className="voice-picker" aria-labelledby="voice-title"
    onCancel={event => { event.preventDefault(); if (current) dismiss(); }}>
    <h2 id="voice-title">{t('chooseLanguage')}</h2>
    <p className="muted">{t('languageHelp')}</p>
    <label className="low-data">
      <input type="checkbox" checked={lowData} onChange={event => setLowData(event.target.checked)} />
      <span><strong>{t('lowData')}</strong><span className="small muted">{t('lowDataHelp')}</span></span>
    </label>
    <div className="voice-grid">
      {voiceLanguages.map(option => <button type="button" className="voice-option" key={option.id}
        aria-pressed={current === option.id} onClick={() => choose(option.id)}>
        <span lang={speechLocale(option.id)} dir={option.rtl ? 'rtl' : undefined}>{option.label}</span>
        {option.name !== option.label && <small>{option.name}{option.beta ? ' · Beta' : ''}</small>}
      </button>)}
    </div>
    {current && <button type="button" className="secondary" onClick={dismiss}>{t('back')}</button>}
  </dialog>;
}

function VoiceDownload({ open, progress, dismiss, setLowData, t }) {
  const dialog = useRef(null);
  useEffect(() => {
    if (open && !dialog.current.open) dialog.current.showModal();
    if (!open && dialog.current.open) dialog.current.close();
  }, [open]);
  const complete = progress.stage === 'prepare';
  const fraction = !complete && progress.total ? Math.min(progress.loaded / progress.total, 1) : null;
  const megabytes = (progress.loaded || 0) / (1024 * 1024);
  return <dialog ref={dialog} className="voice-picker download-dialog" aria-labelledby="download-title"
    onCancel={event => { event.preventDefault(); dismiss(); }}>
    <h2 id="download-title">{t('preparing')}</h2>
    <p className="muted">{t('progressHelp')}</p>
    <div className="download-progress">
      <p>{complete ? t('preparing') : megabytes ? t('downloaded', { size: megabytes.toFixed(1) }) : t('connecting')}
        {fraction !== null && <strong> {Math.round(fraction * 100)}%</strong>}</p>
      <progress aria-label={t('download')} max="1" value={complete ? 1 : fraction ?? undefined} />
    </div>
    <div className="dialog-actions">
      <button className="secondary" type="button" onClick={dismiss}>{t('continue')}</button>
      <button className="text-button" type="button" onClick={() => setLowData(true)}>{t('lowData')}</button>
    </div>
    <p className="small muted">{t('lowDataHelp')}</p>
  </dialog>;
}

const portal = 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/stockAvailability.cnt';
const official = {
  stock: portal,
  directory: 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt',
  camps: 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/campSchedule.cnt',
};
const demoUtterances = [
  'demoExample', 'demoGovernmentExample', 'demoNegativeExample', 'demoComponentExample', 'demoDirectoryExample', 'demoCampsExample',
];
const formatTime = (value, language) => new Intl.DateTimeFormat(speechLocale(language), {
  dateStyle: 'medium', timeStyle: 'short', timeZone: 'Asia/Kolkata',
}).format(new Date(value));

async function post(path, data, timeout = 32000) {
  const response = await fetch('/api/' + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
    signal: AbortSignal.timeout(timeout),
  });
  const payload = await response.json();
  if (!response.ok) throw new Error(payload.error || 'The request failed. Please try again.');
  return payload;
}

function RequestCard({ plan, missing, demo, busy, search, replay, t, language }) {
  const location = locationLabel(plan);
  const stock = !plan || plan.task === 'stock';
  const fields = stock ? [
    ['location', location],
    ['component', plan?.component], ['units', plan?.units],
    ['centreType', plan && t(plan.governmentOnly ? 'government' : 'all')],
  ] : [
    ['search', t(plan.task)], ['location', location],
    ...(plan.task === 'camps' ? [['dates', dateRange(plan, language)]] : []),
  ];
  const ready = plan && !missing.length;

  return <section className="panel request" aria-labelledby="request-title" aria-busy={busy === 'search'}>
    <div className="section-title">
      <h2 id="request-title" tabIndex={-1}>{t('review')}</h2>
      {plan && <button className="icon-button" type="button" aria-label={t('readRequest')} title={t('readRequest')} onClick={replay}>
        <Volume2 size={18} aria-hidden="true" />
      </button>}
    </div>
    <p className="request-state" role="status">{ready && <Check size={16} aria-hidden="true" />}{t(ready ? 'ready' : plan ? 'complete' : 'waiting')}</p>
    {stock && <div className="request-group">
      <div className="group-mark">{plan?.group ? bloodLabel(plan.group) : <Droplet size={23} strokeWidth={1.65} aria-hidden="true" />}</div>
      <div><strong>{t('group')}</strong>{!plan?.group && <span className="small muted">{t('missing')}</span>}</div>
    </div>}
    <dl className="facts">
      {fields.map(([label, value]) => <div key={label}><dt>{t(label)}</dt><dd className={value ? undefined : 'muted'}>{value || '—'}</dd></div>)}
    </dl>
    {ready && stock && !plan.units && <p className="small muted">{t('noQuantity')}</p>}
    <div className="request-actions">
      <button className="primary" type="button" disabled={!ready || !!busy} onClick={search}>
        {busy === 'search' ? <LoaderCircle className="spin" size={17} /> : <Search size={17} />}
        {t(busy === 'search' ? 'searching' : demo ? 'confirmDemo' : 'confirm')}
      </button>
    </div>
  </section>;
}

// Calling is the point of a result, so it is the largest control on the card.
// Directions open the visitor's maps app, which works out the distance without this app seeing their location.
function ContactActions({ name, phone, place, t }) {
  return <div className="contact-actions">
    {phone && <a className="call" href={'tel:' + phone.replace(/[^\d+]/g, '')}>
      <Phone size={20} aria-hidden="true" />
      <span className="call-text"><span>{t('callNow')}</span> <bdi dir="ltr">{phone}</bdi></span>
      <span className="sr-only">, {name}</span>
    </a>}
    {place && <a className="directions" href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(place)} target="_blank" rel="noreferrer">
      <Navigation size={16} aria-hidden="true" />{t('directions')}<span className="sr-only">, {name}</span>
    </a>}
  </div>;
}

function CentreCard({ centre, demo, units, t, language }) {
  const stock = centre.stock === null ? t('unknownStock') : centre.stock === 0 ? t('noStock') : null;
  const warnings = centre.warnings.flatMap(warning => {
    if (warning === 'Source marks this as a demo or test listing.') return [t('warningTest')];
    if (warning === 'Source contains an invalid stock value.') return [t('warningInvalid')];
    return [];
  });
  return <article className="centre">
    <div className="centre-main">
      <p className="small muted category">{centre.category}</p>
      <h2>{centre.name}</h2>
      <p className="address"><MapPin size={16} aria-hidden="true" />{centre.address}</p>
      <p className="stamp"><Clock3 size={16} aria-hidden="true" />{centre.updatedAt ? `${formatTime(centre.updatedAt, language)} IST · ${t(centre.freshness)}` : t('noReportTime')}</p>
      {warnings.length > 0 && <ul className="issues">{warnings.map(warning => <li key={warning}>{warning}</li>)}</ul>}
    </div>
    <div className="centre-stock">
      {stock ? <strong>{stock}</strong> : <span className="stock-count"><strong>{centre.stock}</strong>{t(centre.stock === 1 ? 'reportedUnit' : 'reportedUnits')}</span>}
      {centre.stock > 0 && units && centre.stock < units && <p className="small muted">{t('below')}</p>}
      {!demo && !centre.suspicious && <ContactActions name={centre.name} phone={centre.phone} t={t}
        place={centre.address === 'Address not supplied' ? null : `${centre.name}, ${centre.address}`} />}
    </div>
  </article>;
}

function DiscoveryCard({ centre, plan, demo, t, language }) {
  const spot = plan.task === 'camps' ? centre.venue : centre.name;
  const place = spot && [spot, plan.district, plan.state].filter(Boolean).join(', ');
  return <article className="centre">
    <div className="centre-heading"><h2>{centre.name}</h2></div>
    {plan.task === 'camps' ? <>
      <p className="stamp"><CalendarDays size={16} aria-hidden="true" />{formatDate(centre.date, language)}{centre.time && ` · ${centre.time} IST`}</p>
      {centre.venue && <p className="address"><MapPin size={16} aria-hidden="true" />{centre.venue}</p>}
      {centre.host && <p className="small muted">{t('centre')} · {centre.host}</p>}
    </> : <p className="address"><MapPin size={16} aria-hidden="true" />{locationLabel(plan)}</p>}
    {!demo && !centre.phone && <p className="small muted">{t('noPhone')}</p>}
    {!demo && <ContactActions name={centre.name} phone={centre.phone} place={place} t={t} />}
  </article>;
}

function Results({ result, replay, forget, t, language }) {
  if (!result) return null;
  const demo = result.source === 'demo';
  const { plan, centres } = result;
  const stock = plan.task === 'stock';
  const details = stock ? [locationLabel(plan), bloodLabel(plan.group), plan.component]
    : [locationLabel(plan), plan.task === 'camps' ? dateRange(plan, language) : null].filter(Boolean);
  const notice = t(demo ? 'fictional' : `${plan.task}Note`);
  return <section className="results" aria-labelledby="results-title">
    <div className="section-title results-title">
      <div><h1 id="results-title" tabIndex="-1">{t(stock ? 'results' : plan.task)}</h1>
        <p className="muted">{details.join(' · ')}</p>
      </div>
      <div className="result-actions">
        <span className={demo ? 'demo-label' : 'small muted'}>{t(demo ? 'fictional' : 'source')}</span>
        <button className="icon-button" type="button" aria-label={t('readResults')} title={t('readResults')} onClick={replay}><Volume2 size={18} aria-hidden="true" /></button>
      </div>
    </div>
    {!demo && <div className="result-note">
      <Info size={18} aria-hidden="true" />
      <div>{notice}{!demo && <> <a href={official[plan.task]} target="_blank" rel="noreferrer">{t('viewSource')}</a>.</>}</div>
    </div>}
    {(result.stale || result.saved) && <div className="result-note stale-note" role="status">
      <CircleAlert size={18} aria-hidden="true" /><div>{t('savedNote')}</div>
    </div>}
    <div className="result-meta"><strong>{t(centres.length === 1 ? 'listing' : 'listings', { count: centres.length })}</strong>
      {!demo && <span className="small muted">{t('retrieved', { time: formatTime(result.fetchedAt, language) })}</span>}
    </div>
    {centres.length ? <div className={stock ? 'centre-grid stock-list' : 'centre-grid'}>
      {centres.map((centre, index) => stock
        ? <CentreCard key={centre.id + ':' + index} centre={centre} demo={demo} units={plan.units} t={t} language={language} />
        : <DiscoveryCard key={centre.id + ':' + index} centre={centre} demo={demo} plan={plan} t={t} language={language} />)}
    </div> : <p className="empty">{t(plan.task === 'camps' ? 'noCamps' : 'noCentres')}</p>}
    {!demo && <button type="button" className="text-button" onClick={forget}>{t('forgetSaved')}</button>}
  </section>;
}

function App() {
  const [health, setHealth] = useState(null);
  const [mode, setMode] = useState('live');
  const [plan, setPlan] = useState(null);
  const [missing, setMissing] = useState([]);
  const [turns, setTurns] = useState([]);
  const [draft, setDraft] = useState('');
  const [autoSend, setAutoSend] = useState(true);
  const [busy, setBusy] = useState(null);
  const [spokenReplies, setSpokenReplies] = useState(true);
  const [chosenLanguage, setChosenLanguage] = useState(savedLanguage);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [voiceState, setVoiceState] = useState('loading');
  const [downloadDismissed, setDownloadDismissed] = useState(true);
  const [voiceProgress, setVoiceProgress] = useState({ stage: 'download' });
  const [reloadVoice, setReloadVoice] = useState(0);
  const [player] = useState(createVoicePlayer);
  const [audioNotice, setAudioNotice] = useState('');
  const [error, setError] = useState('');
  const [result, setResult] = useState(null);
  const [screen, setScreen] = useState('search');
  const [lowData, setLowDataState] = useState(initialLowData);
  const [online, setOnline] = useState(() => navigator.onLine !== false);
  const [hasSaved, setHasSaved] = useState(() => Boolean(loadResult()));
  const [installPrompt, setInstallPrompt] = useState(null);
  const input = useRef(null);
  const turnList = useRef(null);
  const lock = useRef(false);
  const sendTimer = useRef(null);
  const composing = useRef(false);
  const demo = mode === 'demo';
  const language = chosenLanguage || 'en';
  const t = uiText(language);
  const confirmCommand = regional[language]?.confirm || (language === 'hi' ? 'खोज शुरू करो' : language === 'hinglish' ? 'सर्च करो' : 'confirm search');

  useEffect(() => {
    document.documentElement.lang = interfaceLocale(language);
    document.documentElement.dir = languageById[language].rtl && isTranslated(language) ? 'rtl' : 'ltr';
    document.title = `Rakt Khoj · ${uiText(language)('title')}`;
  }, [language]);

  function cancelAutoSend() {
    clearTimeout(sendTimer.current);
    sendTimer.current = null;
  }

  function scheduleSend(field) {
    cancelAutoSend();
    if (!autoSend || composing.current || lock.current || !field.value.trim()) return;
    const value = field.value;
    sendTimer.current = setTimeout(() => {
      sendTimer.current = null;
      if (field.isConnected && field.value === value && !composing.current && !lock.current) {
        field.form?.requestSubmit();
      }
    }, 700);
  }

  useEffect(() => () => clearTimeout(sendTimer.current), []);

  useEffect(() => {
    const connection = () => setOnline(navigator.onLine);
    const offerInstall = event => { event.preventDefault(); setInstallPrompt(event); };
    const installed = () => setInstallPrompt(null);
    const listeners = [['online', connection], ['offline', connection], ['beforeinstallprompt', offerInstall], ['appinstalled', installed]];
    listeners.forEach(([name, listener]) => window.addEventListener(name, listener));
    return () => listeners.forEach(([name, listener]) => window.removeEventListener(name, listener));
  }, []);

  function setLowData(value) {
    rememberLowData(value);
    if (value) {
      player.release();
      setDownloadDismissed(true);
    }
    setLowDataState(value);
  }

  function install() {
    installPrompt.prompt();
    setInstallPrompt(null);
  }

  function openSaved() {
    player.unlock();
    const saved = loadResult();
    setHasSaved(Boolean(saved));
    if (!saved) return;
    setResult(saved);
    setScreen('results');
  }

  function forgetSaved() {
    window.speechSynthesis?.cancel();
    forgetResult();
    setHasSaved(false);
    setResult(null);
    backToSearch();
  }

  // Words spoken into the microphone are added after anything already typed.
  const dictationBase = useRef('');
  const mic = useSpeechInput({
    language,
    onInterim: text => setDraft(joinDraft(dictationBase.current, text)),
    onFinal: text => {
      setDraft(joinDraft(dictationBase.current, text));
      // Let the field show the text first, then use the same auto-send timer as pasted text.
      requestAnimationFrame(() => { if (input.current) scheduleSend(input.current); });
    },
  });

  function silence() {
    player.stop();
    window.speechSynthesis?.cancel();
  }

  function toggleMic() {
    player.unlock();
    if (mic.listening) { mic.stop(); return; }
    cancelAutoSend();
    silence();
    setAudioNotice('');
    setError('');
    dictationBase.current = draft;
    mic.start();
    input.current?.focus();
  }

  useEffect(() => {
    if (turnList.current) turnList.current.scrollTop = turnList.current.scrollHeight;
  }, [turns]);

  useEffect(() => {
    fetch('/api/health').then(r => r.ok ? r.json() : null).then(setHealth).catch(() => {});
  }, []);

  useEffect(() => {
    if (!chosenLanguage) return;
    if (lowData || !languageById[chosenLanguage].model) { setVoiceState('device'); return; }
    let active = true;
    setVoiceState('loading');
    player.warm(chosenLanguage, progress => { if (active) setVoiceProgress(progress); }).then(({ cached }) => {
      if (active) setVoiceState(cached ? 'cached' : 'ready');
    }).catch(() => {
      if (active) setVoiceState('failed');
    });
    return () => { active = false; };
  }, [chosenLanguage, player, reloadVoice, lowData]);

  function chooseLanguage(id) {
    player.stop();
    player.unlock();
    setAudioNotice('');
    setError('');
    if (id !== chosenLanguage) {
      const downloads = Boolean(languageById[id].model) && !lowData;
      setVoiceState(downloads ? 'loading' : 'device');
      setVoiceProgress({ stage: 'download' });
      setDownloadDismissed(!downloads);
      setChosenLanguage(id);
    }
    try { localStorage.setItem(voicePreference, id); } catch {}
    setPickerOpen(false);
  }

  function deviceSpeech(value, replyLanguage) {
    const synthesis = window.speechSynthesis;
    if (!synthesis) {
      setAudioNotice(t('audioUnavailable'));
      return;
    }
    const option = languageById[replyLanguage] || languageById.en;
    // No device voice can read the script of some languages, so only the screen carries the reply.
    if (!option.voices.length) {
      setAudioNotice(t('audioUnavailable'));
      return;
    }
    const voices = synthesis.getVoices();
    const voice = pickVoice(voices, option.voices);
    synthesis.cancel();
    if (voices.length && !voice && replyLanguage !== 'en') {
      setAudioNotice(t(option.model && !lowData ? 'noVoice' : 'audioUnavailable'));
      return;
    }
    const message = new SpeechSynthesisUtterance(value);
    message.lang = voice?.lang || option.voices[0];
    if (voice) message.voice = voice;
    message.onerror = event => {
      if (['interrupted', 'canceled'].includes(event.error)) return;
      setAudioNotice(t('audioFailed'));
    };
    synthesis.speak(message);
  }

  function speak(value, replyLanguage = language, field, { review = false, replay = false } = {}) {
    mic.abort();
    setAudioNotice('');
    if (lowData || !languageById[replyLanguage]?.model || (voiceState === 'failed' && !field)) { deviceSpeech(value, replyLanguage); return; }
    const cue = review ? normalizeVoiceText(confirmationCue(replyLanguage), replyLanguage) : undefined;
    player.speak(normalizeVoiceText(value, replyLanguage), replyLanguage, field, { cue, replay }).catch(() => deviceSpeech(value, replyLanguage));
  }

  function reset(nextMode = mode) {
    cancelAutoSend();
    mic.abort();
    player.stop();
    setMode(nextMode);
    setScreen('search');
    setAudioNotice('');
    setPlan(null);
    setMissing([]);
    setTurns([]);
    setDraft('');
    setError('');
    setResult(null);
  }

  async function run(action, task, replyLanguage = language) {
    if (lock.current) return;
    lock.current = true;
    setError('');
    setBusy(action);
    try { await task(); }
    catch (e) {
      const message = !navigator.onLine ? t('offline')
        : language === 'en' && e.message ? e.message : t(action === 'search' ? 'searchFailed' : 'requestFailed');
      setError(message);
      if (spokenReplies) speak(retryReply(replyLanguage), replyLanguage, 'retry');
    }
    finally { lock.current = false; setBusy(null); }
  }

  function applyInterpretation(text, data) {
    const replyLanguage = interfaceLanguage(language);
    const reply = readRequest(data.plan, data.missing, replyLanguage);
    setTurns(previous => [...previous, { text, reply, language: replyLanguage }]);
    setPlan(data.plan);
    setMissing(data.missing);
    setResult(null);
    setDraft('');
    if (spokenReplies) speak(reply, replyLanguage, data.missing[0], { review: !data.missing.length });
  }

  function replayRequest() {
    player.unlock();
    if (plan) speak(readRequest(plan, missing, language), language, missing[0], { review: !missing.length, replay: true });
  }
  const spokenResults = value => (value.stale || value.saved ? `${t('savedNote')} ` : '') + readResults(value, language);
  function replayResults() {
    player.unlock();
    if (result) speak(spokenResults(result), language, undefined, { replay: true });
  }

  async function submit(event) {
    event.preventDefault();
    cancelAutoSend();
    mic.abort();
    if (composing.current) return;
    const text = draft.trim();
    if (!text || lock.current) return;
    player.unlock();
    const command = text.toLowerCase().replace(/[.!?।]+$/u, '').trim();
    const action = localCommand(text, language);
    if (action === 'confirm') {
      if (!plan || missing.length) {
        setError(t('finishRequest'));
        if (spokenReplies) replayRequest();
        return;
      }
      setDraft('');
      await search();
      input.current?.focus();
      return;
    }
    if (action === 'results' || /^(read (the )?(results|request)( aloud)?|(results?|request) (padho|padh do|sunao)|नतीजे (पढ़ो|सुनाओ)|रिज़ल्ट (पढ़ो|सुनाओ)|अनुरोध (पढ़ो|सुनाओ))$/u.test(command)) {
      const readPlan = /request|अनुरोध/u.test(command);
      if (!(readPlan ? plan : result)) { setError(t(readPlan ? 'dictateFirst' : 'searchFirst')); return; }
      setDraft('');
      setError('');
      if (readPlan) replayRequest();
      else replayResults();
      return;
    }
    await run('interpret', async () => {
      const data = await post('interpret', { text, current: plan, language });
      applyInterpretation(text, data);
    });
    input.current?.focus();
  }

  function sample(step) {
    player.unlock();
    return run('interpret', async () => {
      const data = await post('demo', { step, current: plan });
      applyInterpretation(t(demoUtterances[step]), data);
    });
  }

  async function search() {
    if (!plan || missing.length) return;
    cancelAutoSend();
    mic.abort();
    player.unlock();
    player.stop();
    await run('search', async () => {
      const next = !demo && plan.task === 'stock'
        ? await freshestStock(
          () => post('search', { plan, demo }, 12000),
          () => import('./stock-source.mjs').then(({ searchPublicStock }) => searchPublicStock(plan)))
        : await post('search', { plan, demo });
      if (saveResult(next)) setHasSaved(true);
      setResult(next);
      setScreen('results');
    });
  }

  useEffect(() => {
    if (!result || screen !== 'results') return;
    window.scrollTo(0, 0);
    document.querySelector('#results-title')?.focus({ preventScroll: true });
    // Allow the result screen to paint before starting playback.
    let playbackFrame;
    const paint = requestAnimationFrame(() => {
      playbackFrame = requestAnimationFrame(() => {
        if (spokenReplies) speak(spokenResults(result));
      });
    });
    return () => { cancelAnimationFrame(paint); cancelAnimationFrame(playbackFrame); };
  }, [result, screen]);

  function backToSearch() {
    player.stop();
    setScreen('search');
    requestAnimationFrame(() => {
      window.scrollTo(0, 0);
      const target = input.current || document.getElementById('conversation-title');
      target?.focus({ preventScroll: true });
    });
  }

  return <>
    <VoicePicker open={!chosenLanguage || pickerOpen} current={chosenLanguage} choose={chooseLanguage} dismiss={() => setPickerOpen(false)}
      lowData={lowData} setLowData={setLowData} t={t} />
    <VoiceDownload open={!!chosenLanguage && !pickerOpen && voiceState === 'loading' && !downloadDismissed}
      progress={voiceProgress} dismiss={() => setDownloadDismissed(true)} setLowData={setLowData} t={t} />
    <header className="topbar"><div className="top-inner">
      <a className="brand" href="/"><span className="brand-icon"><Droplet size={21} aria-hidden="true" /></span>Rakt Khoj</a>
      <div className="toolbar-actions" role="group" aria-label={t('voiceSettings')}>
        <button type="button" className="reset language-button" disabled={!!busy} aria-label={`${t('changeLanguage')}, ${languageById[language].label}`} onClick={() => { cancelAutoSend(); mic.abort(); setPickerOpen(true); }}>
          <Languages size={18} aria-hidden="true" /> {languageById[language].label}<ChevronDown size={16} aria-hidden="true" />
        </button>
        <button type="button" className="reset audio-toggle" aria-label={t(spokenReplies ? 'audioOn' : 'audioOff')} title={t(spokenReplies ? 'mute' : 'unmute')} onClick={() => {
          if (spokenReplies) player.stop();
          else player.unlock();
          setSpokenReplies(!spokenReplies);
        }}>{spokenReplies ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}<span>{t(spokenReplies ? 'audioOn' : 'audioOff')}</span></button>
      </div>
    </div></header>
    <main>
      {!online && <div className="key-note offline-note" role="status"><WifiOff size={18} aria-hidden="true" /><span>{t('offline')}</span></div>}
      {screen === 'results' && result ? <div className="results-screen">
        <div className="results-nav">
          <button type="button" className="secondary" onClick={backToSearch}><ArrowLeft size={17} aria-hidden="true" /> {t('back')}</button>
        </div>
        <Results result={result} replay={replayResults} forget={forgetSaved} t={t} language={language} />
        {audioNotice && <div className="error" role="status">{audioNotice}</div>}
      </div> : <>
      <section className="intro" aria-labelledby="page-title">
        <h1 id="page-title">{t('title')}</h1>
        <p>{t('intro')}</p>
        {languageById[language].beta && (isTranslated(language)
          ? <p className="beta-note small"><Info size={16} aria-hidden="true" /><span>{t('betaNote')} <span lang="en">{uiText('en')('betaNote')}</span></span></p>
          : <p className="beta-note small" lang="en"><Info size={16} aria-hidden="true" />The screen and replies for this language are in English for now. You can still speak or type your request in {languageById[language].name}. Confirm important details with the blood centre.</p>)}
      </section>
      {!demo && !result && hasSaved && <button type="button" className="secondary view-saved" onClick={openSaved}>
        <Clock3 size={17} aria-hidden="true" /> {t('viewSaved')}
      </button>}
      <div className="toolbar">
        <div className="modes" role="group" aria-label={t('mode')}>
          <button type="button" aria-pressed={!demo} disabled={!!busy} onClick={() => demo && reset('live')}>{t('live')}</button>
          <button type="button" aria-pressed={demo} disabled={!!busy} onClick={() => !demo && reset('demo')}>{t('demo')}</button>
        </div>
        <div className="toolbar-actions">
          {turns.length > 0 && <button type="button" className="reset" disabled={!!busy} onClick={() => reset()}><RotateCcw size={16} aria-hidden="true" /> {t('reset')}</button>}
        </div>
      </div>
      <div className="workspace">
        <section className="panel conversation" aria-labelledby="conversation-title" aria-busy={busy === 'interpret'}>
          <div className="conversation-heading">
            <span className="wave"><AudioLines size={22} strokeWidth={1.65} aria-hidden="true" /></span>
            <div><h2 id="conversation-title" tabIndex={-1}>{t(demo ? 'demoRequest' : 'conversation')}</h2>
              <p className="small muted">{t(demo ? 'fictional' : 'shortcut')}</p></div>
          </div>
          {turns.length > 0 && <div className="turns" ref={turnList} role="log" aria-label={t('log')} aria-live="polite" tabIndex={0}>
            {turns.map((turn, index) => <div className="turn" key={index}>
              <div className="utterance"><span className="speaker">{t('you')}</span><p>{turn.text}</p></div>
              <div className="reply"><span className="speaker">Rakt Khoj</span><p lang={speechLocale(turn.language)}>{turn.reply}</p></div>
            </div>)}
          </div>}
          {demo ? <div className="demo-controls">
            <div className="demo-buttons">
              {!plan && <>
                <button className="primary" type="button" disabled={!!busy} onClick={() => sample(0)}>{t('demoStock')} <ArrowRight size={16} aria-hidden="true" /></button>
                <button className="secondary" type="button" disabled={!!busy} onClick={() => sample(4)}>{t('demoContacts')}</button>
                <button className="secondary" type="button" disabled={!!busy} onClick={() => sample(5)}>{t('demoCamps')}</button>
              </>}
              {plan && missing.length > 0 && <button className="primary" type="button" disabled={!!busy} onClick={() => sample(3)}>{t('demoComponent')} <ArrowRight size={16} aria-hidden="true" /></button>}
              {plan?.task === 'stock' && !missing.length && <button className="secondary" type="button" disabled={!!busy || plan.governmentOnly} onClick={() => sample(1)}>{t('demoGovernment')}</button>}
              {plan?.task === 'stock' && !missing.length && <button className="secondary" type="button" disabled={!!busy || plan.group === 'B-Ve'} onClick={() => sample(2)}>{t('demoNegative')}</button>}
            </div>
          </div> : <form onSubmit={submit} className="composer">
            {health?.groq === false && <div className="key-note"><Info size={16} aria-hidden="true" /><span>{t('liveUnavailable')} <button type="button" className="text-button" onClick={() => reset('demo')}>{t('demo')}</button></span></div>}
            <label className="sr-only" htmlFor="dictation">{t(plan ? 'answer' : 'dictation')}</label>
            <div className="input-wrap">
              <textarea id="dictation" ref={input} value={draft} maxLength={3000} rows={2} readOnly={!!busy}
                onPointerDown={player.unlock}
                onChange={event => {
                  setDraft(event.target.value);
                  if (event.nativeEvent.inputType === 'insertFromPaste') scheduleSend(event.currentTarget);
                  else { cancelAutoSend(); mic.abort(); }
                }}
                onCompositionStart={() => { composing.current = true; cancelAutoSend(); }}
                onCompositionEnd={() => { composing.current = false; }}
                placeholder={t(plan ? 'addDetail' : 'sayNeed')}
                onKeyDown={event => {
                  if (event.key === 'Escape') cancelAutoSend();
                  if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
                    event.preventDefault();
                    event.currentTarget.form.requestSubmit();
                  }
                }}
                aria-describedby="dictation-help" />
              <div className="input-actions">
                {mic.supported && mic.available && <button type="button" className={mic.listening ? 'secondary mic listening' : 'secondary mic'} disabled={!!busy} onClick={toggleMic}>
                  {mic.listening ? <Square size={16} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
                  <span>{t(mic.listening ? 'micStop' : 'micStart')}</span>
                </button>}
                <span className="mic-status" role="status">{mic.listening ? t('micListening') : ''}</span>
                <button className="primary send" type="submit" disabled={!!busy || !draft.trim()}>
                  {t(busy === 'interpret' ? 'reading' : 'send')}
                  {busy === 'interpret' ? <LoaderCircle size={16} className="spin" aria-hidden="true" /> : <ArrowRight size={16} aria-hidden="true" />}
                </button>
              </div>
            </div>
            <div className="composer-options">
              <label className="auto-send"><input type="checkbox" checked={autoSend} onChange={event => {
                cancelAutoSend();
                setAutoSend(event.target.checked);
              }} /> {t('autoSend')}</label>
              <span className="small muted" id="dictation-help">{plan && !missing.length ? t('sayConfirm', { command: confirmCommand }) : t('sendHint')}</span>
            </div>
            <p className="small muted mic-note">{t(!mic.supported ? 'micUnsupported' : mic.available ? 'micPrivacy' : 'micLanguage')}</p>
          </form>}
          {plan && !missing.length && <a className="review-jump" href="#request-title">{t('reviewJump')} <ArrowRight size={16} aria-hidden="true" /></a>}
          {error && <div className="error" role="alert"><CircleAlert size={18} aria-hidden="true" />{error}</div>}
          {mic.problem && <div className="error" role="alert"><CircleAlert size={18} aria-hidden="true" />{t(mic.problem)}</div>}
          {audioNotice && <div className="error" role="status"><Volume2 size={18} aria-hidden="true" />{audioNotice}</div>}
          {!demo && !turns.length && <div className="examples">
            <h3>{t('examples')}</h3>
            <ul>{['stockExample', 'directoryExample', 'campsExample'].map(key => <li key={key}>“{t(key)}”</li>)}</ul>
          </div>}
          {spokenReplies && ['loading', 'failed'].includes(voiceState) && <div className="voice-status" role="status">
            {voiceState === 'loading' ? <button type="button" className="text-button" onClick={() => setDownloadDismissed(false)}>{t('downloadProgress')}</button>
              : <button type="button" className="text-button" onClick={() => { setVoiceProgress({ stage: 'download' }); setDownloadDismissed(false); setReloadVoice(value => value + 1); }}>{t('retryVoice')}</button>}
          </div>}
        </section>
        <RequestCard plan={plan} missing={missing} demo={demo} busy={busy} search={search} replay={replayRequest} t={t} language={language} />
      </div>
      {result && <button type="button" className="secondary view-previous" onClick={() => setScreen('results')}>{t('viewResults')} <ArrowRight size={16} aria-hidden="true" /></button>}
      </>}
      <footer><span>{t('prototype')}</span>
        {installPrompt && <button type="button" className="text-button" onClick={install}><Download size={16} aria-hidden="true" /> {t('install')}</button>}
        <a href={portal} target="_blank" rel="noreferrer">{t('official')} <ArrowUpRight size={16} aria-hidden="true" /></a></footer>
    </main>
  </>;
}

createRoot(document.getElementById('root')).render(<App />);

// The service worker lets the installed app open without a connection. Vite's dev server does not build it.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
