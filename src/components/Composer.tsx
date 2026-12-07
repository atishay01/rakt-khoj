import { ArrowRight, Info, LoaderCircle, Mic, Square } from 'lucide-react';
import type { FormEvent, RefObject } from 'react';
import type { AutoSend } from '../hooks/use-auto-send.ts';
import type { SpeechInput } from '../hooks/use-speech-input.ts';
import type { Translate } from '../types.ts';
import type { Busy } from './RequestCard.tsx';

interface Props {
  draft: string;
  setDraft: (value: string) => void;
  input: RefObject<HTMLTextAreaElement | null>;
  autoSend: AutoSend;
  mic: SpeechInput;
  busy: Busy;
  // Whether a request has been understood, and whether it is ready to search.
  hasPlan: boolean;
  ready: boolean;
  // Groq is not configured on the server, so only the demo works.
  liveUnavailable: boolean;
  confirmCommand: string;
  submit: (event: FormEvent<HTMLFormElement>) => void;
  toggleMic: () => void;
  tryDemo: () => void;
  unlockAudio: () => void;
  t: Translate;
}

// The dictation box: type, paste or speak a request.
export function Composer(props: Props) {
  const { draft, setDraft, input, autoSend, mic, busy, hasPlan, ready, confirmCommand, t } = props;
  return (
    <form onSubmit={props.submit} className="composer">
      {props.liveUnavailable && (
        <div className="key-note">
          <Info size={16} aria-hidden="true" />
          <span>
            {t('liveUnavailable')}{' '}
            <button type="button" className="text-button" onClick={props.tryDemo}>
              {t('demo')}
            </button>
          </span>
        </div>
      )}
      <label className="sr-only" htmlFor="dictation">
        {t(hasPlan ? 'answer' : 'dictation')}
      </label>
      <div className="input-wrap">
        <textarea
          id="dictation"
          ref={input}
          value={draft}
          maxLength={3000}
          rows={2}
          readOnly={!!busy}
          onPointerDown={props.unlockAudio}
          onChange={(event) => {
            setDraft(event.target.value);
            if ((event.nativeEvent as InputEvent).inputType === 'insertFromPaste')
              autoSend.schedule(event.currentTarget);
            else {
              autoSend.cancel();
              mic.abort();
            }
          }}
          onCompositionStart={autoSend.startComposing}
          onCompositionEnd={autoSend.endComposing}
          placeholder={t(hasPlan ? 'addDetail' : 'sayNeed')}
          onKeyDown={(event) => {
            if (event.key === 'Escape') autoSend.cancel();
            if (event.key === 'Enter' && !event.shiftKey && !event.nativeEvent.isComposing) {
              event.preventDefault();
              event.currentTarget.form?.requestSubmit();
            }
          }}
          aria-describedby="dictation-help"
        />
        <div className="input-actions">
          {mic.supported && mic.available && (
            <button
              type="button"
              className={mic.listening ? 'secondary mic listening' : 'secondary mic'}
              disabled={!!busy}
              onClick={props.toggleMic}
            >
              {mic.listening ? <Square size={16} aria-hidden="true" /> : <Mic size={18} aria-hidden="true" />}
              <span>{t(mic.listening ? 'micStop' : 'micStart')}</span>
            </button>
          )}
          <span className="mic-status" role="status">
            {mic.listening ? t('micListening') : ''}
          </span>
          <button className="primary send" type="submit" disabled={!!busy || !draft.trim()}>
            {t(busy === 'interpret' ? 'reading' : 'send')}
            {busy === 'interpret' ? (
              <LoaderCircle size={16} className="spin" aria-hidden="true" />
            ) : (
              <ArrowRight size={16} aria-hidden="true" />
            )}
          </button>
        </div>
      </div>
      <div className="composer-options">
        <label className="auto-send">
          <input
            type="checkbox"
            checked={autoSend.enabled}
            onChange={(event) => {
              autoSend.cancel();
              autoSend.setEnabled(event.target.checked);
            }}
          />{' '}
          {t('autoSend')}
        </label>
        <span className="small muted" id="dictation-help">
          {ready ? t('sayConfirm', { command: confirmCommand }) : t('sendHint')}
        </span>
      </div>
      <p className="small muted mic-note">
        {t(!mic.supported ? 'micUnsupported' : mic.available ? 'micPrivacy' : 'micLanguage')}
      </p>
    </form>
  );
}
