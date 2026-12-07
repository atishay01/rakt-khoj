import { useEffect, useState } from 'react';
import { pickVoice } from '../device-voice.mjs';
import { createVoicePlayer, type SpeakOptions } from '../ninada-player.ts';
import { confirmationCue, normalizeVoiceText } from '../replies.mjs';
import type { Translate, VoiceProgress } from '../types.ts';
import { languageById } from '../voice-languages.mjs';

// loading: the Ninada voice is downloading. cached or ready: it can speak.
// failed: it could not load. device: replies use the browser's own voice.
export type VoiceState = 'loading' | 'cached' | 'ready' | 'failed' | 'device';

export interface VoiceOptions {
  // The language the visitor picked, or null before they pick one.
  chosenLanguage: string | null;
  language: string;
  lowData: boolean;
  t: Translate;
  // Runs before anything is spoken, so the microphone never hears the app's own voice.
  beforeSpeaking: () => void;
}

export interface SpeakRequest extends SpeakOptions {
  // Marks a review of the request, which ends by asking the visitor to confirm.
  review?: boolean;
}

// Spoken replies: the Ninada voice for the languages it supports, otherwise the device's own voice.
export function useVoice({ chosenLanguage, language, lowData, t, beforeSpeaking }: VoiceOptions) {
  const [player] = useState(createVoicePlayer);
  const [downloadDismissed, setDownloadDismissed] = useState(true);
  const [progress, setProgress] = useState<VoiceProgress>({ stage: 'download' });
  const [reload, setReload] = useState(0);
  const [notice, setNotice] = useState('');
  // How the last voice load ended. A new language, a retry or leaving low-data mode starts a new
  // load, and until it ends the voice counts as loading.
  const [loaded, setLoaded] = useState<{ load: string; state: 'cached' | 'ready' | 'failed' } | null>(null);
  const usesDevice = Boolean(chosenLanguage) && (lowData || !languageById[chosenLanguage!].model);
  const load = `${chosenLanguage}:${reload}:${lowData}`;
  const state: VoiceState = usesDevice ? 'device' : loaded?.load === load ? loaded.state : 'loading';

  useEffect(() => {
    if (!chosenLanguage || usesDevice) return;
    let active = true;
    player
      .warm(chosenLanguage, (update) => {
        if (active) setProgress(update);
      })
      .then(({ cached }) => {
        if (active) setLoaded({ load, state: cached ? 'cached' : 'ready' });
      })
      .catch(() => {
        if (active) setLoaded({ load, state: 'failed' });
      });
    return () => {
      active = false;
    };
  }, [chosenLanguage, usesDevice, player, load]);

  // Called when the visitor switches language, before the download starts.
  function prepare(id: string) {
    const downloads = Boolean(languageById[id].model) && !lowData;
    setProgress({ stage: 'download' });
    setDownloadDismissed(!downloads);
  }

  // Stops any download and frees the engine, for low-data mode.
  function release() {
    player.release();
    setDownloadDismissed(true);
  }

  function retry() {
    setProgress({ stage: 'download' });
    setDownloadDismissed(false);
    setReload((value) => value + 1);
  }

  function deviceSpeech(value: string, replyLanguage: string) {
    const synthesis = window.speechSynthesis;
    if (!synthesis) {
      setNotice(t('audioUnavailable'));
      return;
    }
    const option = languageById[replyLanguage] || languageById.en;
    // No device voice can read the script of some languages, so only the screen carries the reply.
    if (!option.voices.length) {
      setNotice(t('audioUnavailable'));
      return;
    }
    const voices = synthesis.getVoices();
    const voice = pickVoice(voices, option.voices);
    synthesis.cancel();
    if (voices.length && !voice && replyLanguage !== 'en') {
      setNotice(t(option.model && !lowData ? 'noVoice' : 'audioUnavailable'));
      return;
    }
    const message = new SpeechSynthesisUtterance(value);
    message.lang = voice?.lang || option.voices[0];
    if (voice) message.voice = voice;
    message.onerror = (event) => {
      if (['interrupted', 'canceled'].includes(event.error)) return;
      setNotice(t('audioFailed'));
    };
    synthesis.speak(message);
  }

  // `field` names the recorded prompt to play instead, such as the question for a missing field.
  function speak(
    value: string,
    replyLanguage = language,
    field?: string,
    { review = false, replay = false }: SpeakRequest = {},
  ) {
    beforeSpeaking();
    setNotice('');
    if (lowData || !languageById[replyLanguage]?.model || (state === 'failed' && !field)) {
      deviceSpeech(value, replyLanguage);
      return;
    }
    const cue = review ? normalizeVoiceText(confirmationCue(replyLanguage), replyLanguage) : undefined;
    player
      .speak(normalizeVoiceText(value, replyLanguage), replyLanguage, field, { cue, replay })
      .catch(() => deviceSpeech(value, replyLanguage));
  }

  return {
    player,
    state,
    progress,
    downloadDismissed,
    dismissDownload: () => setDownloadDismissed(true),
    showDownload: () => setDownloadDismissed(false),
    notice,
    clearNotice: () => setNotice(''),
    prepare,
    release,
    retry,
    speak,
  };
}
