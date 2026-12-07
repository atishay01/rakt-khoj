import { ArrowUpRight, Download } from 'lucide-react';
import { portal } from '../api.ts';
import type { Translate } from '../types.ts';

interface Props {
  // Offers to install the app, when the browser allows it.
  install: (() => void) | null;
  t: Translate;
}

export function Footer({ install, t }: Props) {
  return (
    <footer>
      <span>{t('prototype')}</span>
      {install && (
        <button type="button" className="text-button" onClick={install}>
          <Download size={16} aria-hidden="true" /> {t('install')}
        </button>
      )}
      <a href={portal} target="_blank" rel="noreferrer">
        {t('official')} <ArrowUpRight size={16} aria-hidden="true" />
      </a>
    </footer>
  );
}
