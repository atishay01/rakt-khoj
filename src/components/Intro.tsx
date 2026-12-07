import { Info } from 'lucide-react';
import type { Translate } from '../types.ts';
import { uiText } from '../ui-language.mjs';
import { isTranslated, languageById } from '../voice-languages.mjs';

interface Props {
  language: string;
  t: Translate;
}

// The page heading, with a Beta warning for languages whose wording has no native review.
export function Intro({ language, t }: Props) {
  const option = languageById[language];
  return (
    <section className="intro" aria-labelledby="page-title">
      <h1 id="page-title">{t('title')}</h1>
      <p>{t('intro')}</p>
      {option.beta &&
        (isTranslated(language) ? (
          <p className="beta-note small">
            <Info size={16} aria-hidden="true" />
            <span>
              {t('betaNote')} <span lang="en">{uiText('en')('betaNote')}</span>
            </span>
          </p>
        ) : (
          <p className="beta-note small" lang="en">
            <Info size={16} aria-hidden="true" />
            The screen and replies for this language are in English for now. You can still speak or type your request in{' '}
            {option.name}. Confirm important details with the blood centre.
          </p>
        ))}
    </section>
  );
}
