import { useModalDialog } from '../hooks/use-modal-dialog.ts';
import { speechLocale } from '../replies.mjs';
import type { Translate } from '../types.ts';
import { voiceLanguages } from '../voice-languages.mjs';

interface Props {
  open: boolean;
  // The language in use, or null on the first visit, when a language must be chosen.
  current: string | null;
  choose: (id: string) => void;
  dismiss: () => void;
  lowData: boolean;
  setLowData: (value: boolean) => void;
  t: Translate;
}

export function VoicePicker({ open, current, choose, dismiss, lowData, setLowData, t }: Props) {
  const dialog = useModalDialog(open);
  return (
    <dialog
      ref={dialog}
      className="voice-picker"
      aria-labelledby="voice-title"
      onCancel={(event) => {
        event.preventDefault();
        if (current) dismiss();
      }}
    >
      <h2 id="voice-title">{t('chooseLanguage')}</h2>
      <p className="muted">{t('languageHelp')}</p>
      <label className="low-data">
        <input type="checkbox" checked={lowData} onChange={(event) => setLowData(event.target.checked)} />
        <span>
          <strong>{t('lowData')}</strong>
          <span className="small muted">{t('lowDataHelp')}</span>
        </span>
      </label>
      <div className="voice-grid">
        {voiceLanguages.map((option) => (
          <button
            type="button"
            className="voice-option"
            key={option.id}
            aria-pressed={current === option.id}
            onClick={() => choose(option.id)}
          >
            <span lang={speechLocale(option.id)} dir={option.rtl ? 'rtl' : undefined}>
              {option.label}
            </span>
            {option.name !== option.label && (
              <small>
                {option.name}
                {option.beta ? ' · Beta' : ''}
              </small>
            )}
          </button>
        ))}
      </div>
      {current && (
        <button type="button" className="secondary" onClick={dismiss}>
          {t('back')}
        </button>
      )}
    </dialog>
  );
}
