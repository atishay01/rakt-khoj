import { useEffect, useEffectEvent, useRef, useState, type FormEvent } from 'react';
import { ArrowLeft, ArrowRight, AudioLines, CircleAlert, Clock3, RotateCcw, Volume2, WifiOff } from 'lucide-react';
import { fetchHealth, post } from './api.ts';
import { Composer } from './components/Composer.tsx';
import { DemoControls } from './components/DemoControls.tsx';
import { Footer } from './components/Footer.tsx';
import { Intro } from './components/Intro.tsx';
import { RequestCard, type Busy } from './components/RequestCard.tsx';
import { Results } from './components/Results.tsx';
import { TopBar } from './components/TopBar.tsx';
import { Turns, type Turn } from './components/Turns.tsx';
import { VoiceDownload } from './components/VoiceDownload.tsx';
import { VoicePicker } from './components/VoicePicker.tsx';
import { useAutoSend } from './hooks/use-auto-send.ts';
import { useBrowserStatus } from './hooks/use-browser-status.ts';
import { useSpeechInput } from './hooks/use-speech-input.ts';
import { useVoice } from './hooks/use-voice.ts';
import { initialLowData, rememberLowData } from './low-data.mjs';
import { readRequest, readResults, retryReply } from './replies.mjs';
import { forgetResult, loadResult, saveResult } from './saved-results.mjs';
import { joinDraft } from './speech-input.mjs';
import { freshestStock } from './stock-fallback.mjs';
import type { Health, Interpretation, MissingField, Plan, SearchResult, UiKey } from './types.ts';
import { uiText } from './ui-language.mjs';
import {
  interfaceLanguage,
  interfaceLocale,
  isTranslated,
  languageById,
  localCommand,
  regional,
} from './voice-languages.mjs';

const voicePreference = 'rakt-khoj.voice-language';
function savedLanguage() {
  try {
    const id = localStorage.getItem(voicePreference);
    return id && Object.hasOwn(languageById, id) ? id : null;
  } catch {
    return null;
  }
}

// The scripted demo steps, in the order the server's demoPlan() numbers them.
const demoUtterances: UiKey[] = [
  'demoExample',
  'demoGovernmentExample',
  'demoNegativeExample',
  'demoComponentExample',
  'demoDirectoryExample',
  'demoCampsExample',
];

// "Read the results" and "read the request" in English, Hinglish and Hindi.
const readAloud =
  /^(read (the )?(results|request)( aloud)?|(results?|request) (padho|padh do|sunao)|नतीजे (पढ़ो|सुनाओ)|रिज़ल्ट (पढ़ो|सुनाओ)|अनुरोध (पढ़ो|सुनाओ))$/u;

export function App() {
  const [health, setHealth] = useState<Health | null>(null);
  const [mode, setMode] = useState<'live' | 'demo'>('live');
  const [plan, setPlan] = useState<Plan | null>(null);
  const [missing, setMissing] = useState<MissingField[]>([]);
  const [turns, setTurns] = useState<Turn[]>([]);
  const [draft, setDraft] = useState('');
  const [busy, setBusy] = useState<Busy>(null);
  const [spokenReplies, setSpokenReplies] = useState(true);
  const [chosenLanguage, setChosenLanguage] = useState(savedLanguage);
  const [pickerOpen, setPickerOpen] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<SearchResult | null>(null);
  const [screen, setScreen] = useState<'search' | 'results'>('search');
  const [lowData, setLowDataState] = useState(() => initialLowData());
  const [hasSaved, setHasSaved] = useState(() => Boolean(loadResult()));
  const { online, install } = useBrowserStatus();
  const input = useRef<HTMLTextAreaElement>(null);
  // True while a request runs, so a second one cannot start before React re-renders.
  const lock = useRef(false);
  const autoSend = useAutoSend(lock);
  const demo = mode === 'demo';
  const language = chosenLanguage || 'en';
  const t = uiText(language);
  const confirmCommand =
    regional[language]?.confirm ||
    (language === 'hi' ? 'खोज शुरू करो' : language === 'hinglish' ? 'सर्च करो' : 'confirm search');

  useEffect(() => {
    document.documentElement.lang = interfaceLocale(language);
    document.documentElement.dir = languageById[language].rtl && isTranslated(language) ? 'rtl' : 'ltr';
    document.title = `Rakt Khoj · ${uiText(language)('title')}`;
  }, [language]);

  useEffect(() => {
    fetchHealth().then(setHealth);
  }, []);

  // Words spoken into the microphone are added after anything already typed.
  const dictationBase = useRef('');
  const mic = useSpeechInput({
    language,
    onInterim: (text) => setDraft(joinDraft(dictationBase.current, text)),
    onFinal: (text) => {
      setDraft(joinDraft(dictationBase.current, text));
      // Let the field show the text first, then use the same auto-send timer as pasted text.
      requestAnimationFrame(() => {
        if (input.current) autoSend.schedule(input.current);
      });
    },
  });

  const voice = useVoice({ chosenLanguage, language, lowData, t, beforeSpeaking: mic.abort });
  const { player, speak } = voice;

  function setLowData(value: boolean) {
    rememberLowData(value);
    if (value) voice.release();
    setLowDataState(value);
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

  function toggleMic() {
    player.unlock();
    if (mic.listening) {
      mic.stop();
      return;
    }
    autoSend.cancel();
    player.stop();
    window.speechSynthesis?.cancel();
    voice.clearNotice();
    setError('');
    dictationBase.current = draft;
    mic.start();
    input.current?.focus();
  }

  function chooseLanguage(id: string) {
    player.stop();
    player.unlock();
    voice.clearNotice();
    setError('');
    if (id !== chosenLanguage) {
      voice.prepare(id);
      setChosenLanguage(id);
    }
    try {
      localStorage.setItem(voicePreference, id);
    } catch {
      // Private browsing can refuse storage; the choice then lasts for this visit only.
    }
    setPickerOpen(false);
  }

  function reset(nextMode = mode) {
    autoSend.cancel();
    mic.abort();
    player.stop();
    setMode(nextMode);
    setScreen('search');
    voice.clearNotice();
    setPlan(null);
    setMissing([]);
    setTurns([]);
    setDraft('');
    setError('');
    setResult(null);
  }

  async function run(action: 'interpret' | 'search', task: () => Promise<void>, replyLanguage = language) {
    if (lock.current) return;
    lock.current = true;
    setError('');
    setBusy(action);
    try {
      await task();
    } catch (e) {
      const reason = e instanceof Error ? e.message : '';
      const message = !navigator.onLine
        ? t('offline')
        : language === 'en' && reason
          ? reason
          : t(action === 'search' ? 'searchFailed' : 'requestFailed');
      setError(message);
      if (spokenReplies) speak(retryReply(replyLanguage), replyLanguage, 'retry');
    } finally {
      lock.current = false;
      setBusy(null);
    }
  }

  function applyInterpretation(text: string, data: Interpretation) {
    const replyLanguage = interfaceLanguage(language);
    const reply = readRequest(data.plan, data.missing, replyLanguage);
    setTurns((previous) => [...previous, { text, reply, language: replyLanguage }]);
    setPlan(data.plan);
    setMissing(data.missing);
    setResult(null);
    setDraft('');
    if (spokenReplies) speak(reply, replyLanguage, data.missing[0], { review: !data.missing.length });
  }

  function replayRequest() {
    player.unlock();
    if (plan)
      speak(readRequest(plan, missing, language), language, missing[0], { review: !missing.length, replay: true });
  }
  // Older answers are always announced as possibly out of date before they are read.
  const spokenResults = (value: SearchResult) =>
    (value.stale || value.saved ? `${t('savedNote')} ` : '') + readResults(value, language);
  function replayResults() {
    player.unlock();
    if (result) speak(spokenResults(result), language, undefined, { replay: true });
  }

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    autoSend.cancel();
    mic.abort();
    if (autoSend.isComposing()) return;
    const text = draft.trim();
    if (!text || lock.current) return;
    player.unlock();
    const command = text
      .toLowerCase()
      .replace(/[.!?।]+$/u, '')
      .trim();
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
    if (action === 'results' || readAloud.test(command)) {
      const readPlan = /request|अनुरोध/u.test(command);
      if (!(readPlan ? plan : result)) {
        setError(t(readPlan ? 'dictateFirst' : 'searchFirst'));
        return;
      }
      setDraft('');
      setError('');
      if (readPlan) replayRequest();
      else replayResults();
      return;
    }
    await run('interpret', async () => {
      const data = await post<Interpretation>('interpret', { text, current: plan, language });
      applyInterpretation(text, data);
    });
    input.current?.focus();
  }

  function sample(step: number) {
    player.unlock();
    return run('interpret', async () => {
      const data = await post<Interpretation>('demo', { step, current: plan });
      applyInterpretation(t(demoUtterances[step]), data);
    });
  }

  async function search() {
    if (!plan || missing.length) return;
    autoSend.cancel();
    mic.abort();
    player.unlock();
    player.stop();
    await run('search', async () => {
      const next =
        !demo && plan.task === 'stock'
          ? await freshestStock(
              () => post<SearchResult>('search', { plan, demo }, 12000),
              () => import('./stock-source.mjs').then(({ searchPublicStock }) => searchPublicStock(plan)),
            )
          : await post<SearchResult>('search', { plan, demo });
      if (saveResult(next)) setHasSaved(true);
      setResult(next);
      setScreen('results');
    });
  }

  // Reads the results with whatever voice and settings are current when playback starts.
  const announceResults = useEffectEvent((value: SearchResult) => {
    if (spokenReplies) speak(spokenResults(value));
  });

  useEffect(() => {
    if (!result || screen !== 'results') return;
    window.scrollTo(0, 0);
    document.querySelector<HTMLElement>('#results-title')?.focus({ preventScroll: true });
    // Allow the result screen to paint before starting playback.
    let playbackFrame: number | undefined;
    const paint = requestAnimationFrame(() => {
      playbackFrame = requestAnimationFrame(() => announceResults(result));
    });
    return () => {
      cancelAnimationFrame(paint);
      if (playbackFrame !== undefined) cancelAnimationFrame(playbackFrame);
    };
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

  function toggleAudio() {
    if (spokenReplies) player.stop();
    else player.unlock();
    setSpokenReplies(!spokenReplies);
  }

  const ready = Boolean(plan && !missing.length);

  return (
    <>
      <VoicePicker
        open={!chosenLanguage || pickerOpen}
        current={chosenLanguage}
        choose={chooseLanguage}
        dismiss={() => setPickerOpen(false)}
        lowData={lowData}
        setLowData={setLowData}
        t={t}
      />
      <VoiceDownload
        open={!!chosenLanguage && !pickerOpen && voice.state === 'loading' && !voice.downloadDismissed}
        progress={voice.progress}
        dismiss={voice.dismissDownload}
        setLowData={setLowData}
        t={t}
      />
      <TopBar
        language={language}
        busy={!!busy}
        spokenReplies={spokenReplies}
        changeLanguage={() => {
          autoSend.cancel();
          mic.abort();
          setPickerOpen(true);
        }}
        toggleAudio={toggleAudio}
        t={t}
      />
      <main>
        {!online && (
          <div className="key-note offline-note" role="status">
            <WifiOff size={18} aria-hidden="true" />
            <span>{t('offline')}</span>
          </div>
        )}
        {screen === 'results' && result ? (
          <div className="results-screen">
            <div className="results-nav">
              <button type="button" className="secondary" onClick={backToSearch}>
                <ArrowLeft size={17} aria-hidden="true" /> {t('back')}
              </button>
            </div>
            <Results result={result} replay={replayResults} forget={forgetSaved} t={t} language={language} />
            {voice.notice && (
              <div className="error" role="status">
                {voice.notice}
              </div>
            )}
          </div>
        ) : (
          <>
            <Intro language={language} t={t} />
            {!demo && !result && hasSaved && (
              <button type="button" className="secondary view-saved" onClick={openSaved}>
                <Clock3 size={17} aria-hidden="true" /> {t('viewSaved')}
              </button>
            )}
            <div className="toolbar">
              <div className="modes" role="group" aria-label={t('mode')}>
                <button type="button" aria-pressed={!demo} disabled={!!busy} onClick={() => demo && reset('live')}>
                  {t('live')}
                </button>
                <button type="button" aria-pressed={demo} disabled={!!busy} onClick={() => !demo && reset('demo')}>
                  {t('demo')}
                </button>
              </div>
              <div className="toolbar-actions">
                {turns.length > 0 && (
                  <button type="button" className="reset" disabled={!!busy} onClick={() => reset()}>
                    <RotateCcw size={16} aria-hidden="true" /> {t('reset')}
                  </button>
                )}
              </div>
            </div>
            <div className="workspace">
              <section
                className="panel conversation"
                aria-labelledby="conversation-title"
                aria-busy={busy === 'interpret'}
              >
                <div className="conversation-heading">
                  <span className="wave">
                    <AudioLines size={22} strokeWidth={1.65} aria-hidden="true" />
                  </span>
                  <div>
                    <h2 id="conversation-title" tabIndex={-1}>
                      {t(demo ? 'demoRequest' : 'conversation')}
                    </h2>
                    <p className="small muted">{t(demo ? 'fictional' : 'shortcut')}</p>
                  </div>
                </div>
                {turns.length > 0 && <Turns turns={turns} t={t} />}
                {demo ? (
                  <DemoControls plan={plan} missing={missing} busy={!!busy} sample={sample} t={t} />
                ) : (
                  <Composer
                    draft={draft}
                    setDraft={setDraft}
                    input={input}
                    autoSend={autoSend}
                    mic={mic}
                    busy={busy}
                    hasPlan={!!plan}
                    ready={ready}
                    liveUnavailable={health?.groq === false}
                    confirmCommand={confirmCommand}
                    submit={submit}
                    toggleMic={toggleMic}
                    tryDemo={() => reset('demo')}
                    unlockAudio={player.unlock}
                    t={t}
                  />
                )}
                {ready && (
                  <a className="review-jump" href="#request-title">
                    {t('reviewJump')} <ArrowRight size={16} aria-hidden="true" />
                  </a>
                )}
                {error && (
                  <div className="error" role="alert">
                    <CircleAlert size={18} aria-hidden="true" />
                    {error}
                  </div>
                )}
                {mic.problem && (
                  <div className="error" role="alert">
                    <CircleAlert size={18} aria-hidden="true" />
                    {t(mic.problem)}
                  </div>
                )}
                {voice.notice && (
                  <div className="error" role="status">
                    <Volume2 size={18} aria-hidden="true" />
                    {voice.notice}
                  </div>
                )}
                {!demo && !turns.length && (
                  <div className="examples">
                    <h3>{t('examples')}</h3>
                    <ul>
                      {(['stockExample', 'directoryExample', 'campsExample'] as const).map((key) => (
                        <li key={key}>“{t(key)}”</li>
                      ))}
                    </ul>
                  </div>
                )}
                {spokenReplies && (voice.state === 'loading' || voice.state === 'failed') && (
                  <div className="voice-status" role="status">
                    {voice.state === 'loading' ? (
                      <button type="button" className="text-button" onClick={voice.showDownload}>
                        {t('downloadProgress')}
                      </button>
                    ) : (
                      <button type="button" className="text-button" onClick={voice.retry}>
                        {t('retryVoice')}
                      </button>
                    )}
                  </div>
                )}
              </section>
              <RequestCard
                plan={plan}
                missing={missing}
                demo={demo}
                busy={busy}
                search={search}
                replay={replayRequest}
                t={t}
                language={language}
              />
            </div>
            {result && (
              <button type="button" className="secondary view-previous" onClick={() => setScreen('results')}>
                {t('viewResults')} <ArrowRight size={16} aria-hidden="true" />
              </button>
            )}
          </>
        )}
        <Footer install={install} t={t} />
      </main>
    </>
  );
}
