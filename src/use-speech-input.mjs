import { useCallback, useEffect, useRef, useState } from 'react';
import { recognitionLocales, recognitionProblem, speechRecognitionClass, transcriptFrom } from './speech-input.mjs';

// One dictation at a time. `onInterim` receives the words heard so far and
// `onFinal` receives the finished sentence. Both always see the latest props.
export function useSpeechInput({ language, onInterim, onFinal }) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState(null);
  const [Recognition] = useState(() => speechRecognitionClass());
  const session = useRef(null);
  const callbacks = useRef({ onInterim, onFinal });
  callbacks.current = { onInterim, onFinal };

  const begin = useCallback((candidates, index) => {
    const recognition = new Recognition();
    recognition.lang = candidates[index];
    recognition.continuous = false;
    recognition.interimResults = true;
    recognition.maxAlternatives = 1;
    session.current = recognition;
    let latest = '';
    let delivered = false;
    let failure = null;
    recognition.onstart = () => setListening(true);
    recognition.onresult = event => {
      if (session.current !== recognition) return;
      const { text, final } = transcriptFrom(event.results);
      latest = text;
      if (final && text) {
        delivered = true;
        callbacks.current.onFinal(text);
      } else if (text) {
        callbacks.current.onInterim(text);
      }
    };
    recognition.onerror = event => { failure = event.error; };
    recognition.onend = () => {
      const current = session.current === recognition;
      if (current) session.current = null;
      if (!current) return;
      if (failure === 'language-not-supported' && index + 1 < candidates.length) {
        begin(candidates, index + 1);
        return;
      }
      setListening(false);
      if (failure) setProblem(recognitionProblem(failure));
      // Some browsers end without marking the last segment final.
      else if (!delivered && latest) callbacks.current.onFinal(latest);
    };
    try {
      recognition.start();
    } catch {
      session.current = null;
      setListening(false);
      setProblem('micFailed');
    }
  }, [Recognition]);

  const start = useCallback(() => {
    if (!Recognition || session.current) return;
    setProblem(null);
    const candidates = recognitionLocales(language);
    if (!candidates.length) { setProblem('micLanguage'); return; }
    begin(candidates, 0);
  }, [Recognition, begin, language]);

  // Stop and use what was heard.
  const stop = useCallback(() => { session.current?.stop(); }, []);

  // Stop and throw away the session. Used when the app starts speaking, so the
  // microphone never hears the app's own voice, and when the screen changes.
  const abort = useCallback(() => {
    const recognition = session.current;
    if (!recognition) return;
    session.current = null;
    setListening(false);
    recognition.abort();
  }, []);

  useEffect(() => abort, [language, abort]);

  const available = recognitionLocales(language).length > 0;
  return { supported: Boolean(Recognition), available, listening, problem, start, stop, abort };
}
