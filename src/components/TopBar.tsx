import { ChevronDown, Droplet, Languages, Volume2, VolumeX } from 'lucide-react';
import type { Translate } from '../types.ts';
import { languageById } from '../voice-languages.mjs';

interface Props {
  language: string;
  busy: boolean;
  spokenReplies: boolean;
  changeLanguage: () => void;
  toggleAudio: () => void;
  t: Translate;
}

export function TopBar({ language, busy, spokenReplies, changeLanguage, toggleAudio, t }: Props) {
  return (
    <header className="topbar">
      <div className="top-inner">
        <a className="brand" href="/">
          <span className="brand-icon">
            <Droplet size={21} aria-hidden="true" />
          </span>
          Rakt Khoj
        </a>
        <div className="toolbar-actions" role="group" aria-label={t('voiceSettings')}>
          <button
            type="button"
            className="reset language-button"
            disabled={busy}
            aria-label={`${t('changeLanguage')}, ${languageById[language].label}`}
            onClick={changeLanguage}
          >
            <Languages size={18} aria-hidden="true" /> {languageById[language].label}
            <ChevronDown size={16} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="reset audio-toggle"
            aria-label={t(spokenReplies ? 'audioOn' : 'audioOff')}
            title={t(spokenReplies ? 'mute' : 'unmute')}
            onClick={toggleAudio}
          >
            {spokenReplies ? <Volume2 size={18} aria-hidden="true" /> : <VolumeX size={18} aria-hidden="true" />}
            <span>{t(spokenReplies ? 'audioOn' : 'audioOff')}</span>
          </button>
        </div>
      </div>
    </header>
  );
}
