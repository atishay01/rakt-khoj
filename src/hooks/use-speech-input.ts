import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';
import {
  recognitionLocales,
  recognitionProblem,
  speechRecognitionClass,
  transcriptFrom,
  type Recognition,
} from '../speech-input.mjs';
import type { UiKey } from '../types.ts';

export interface SpeechInputOptions {
  language: string;
  onInterim: (text: string) => void;
  onFinal: (text: string) => void;
}

export type SpeechInput = ReturnType<typeof useSpeechInput>;

// One dictation at a time. `onInterim` receives the words heard so far and
// `onFinal` receives the finished sentence. Both always see the latest props.
export function useSpeechInput({ language, onInterim, onFinal }: SpeechInputOptions) {
  const [listening, setListening] = useState(false);
  const [problem, setProblem] = useState<UiKey | null>(null);
  const [RecognitionClass] = useState(() => speechRecognitionClass());
  const session = useRef<Recognition | null>(null);
  const callbacks = useRef({ onInterim, onFinal });
  // Recognition events arrive after a render has committed, so they always find the latest callbacks.
  useLayoutEffect(() => {
    callbacks.current = { onInterim, onFinal };
  });

  const start = useCallback(() => {
    if (!RecognitionClass || session.current) return;
    setProblem(null);
    const candidates = recognitionLocales(language);
    if (!candidates.length) {
      setProblem('micLanguage');
      return;
    }
    // Tries the language's locales in turn while the browser says it does not support one.
    const listen = (index: number) => {
      const recognition = new RecognitionClass();
      recognition.lang = candidates[index];
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      session.current = recognition;
      let latest = '';
      let delivered = false;
      let failure: string | null = null;
      recognition.onstart = () => setListening(true);
      recognition.onresult = (event) => {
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
      recognition.onerror = (event) => {
        failure = event.error;
      };
      recognition.onend = () => {
        const current = session.current === recognition;
        if (current) session.current = null;
        if (!current) return;
        if (failure === 'language-not-supported' && index + 1 < candidates.length) {
          listen(index + 1);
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
    };
    listen(0);
  }, [RecognitionClass, language]);

  // Stop and use what was heard.
  const stop = useCallback(() => {
    session.current?.stop();
  }, []);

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
  return { supported: Boolean(RecognitionClass), available, listening, problem, start, stop, abort };
}
