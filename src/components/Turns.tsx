import { useEffect, useRef } from 'react';
import { speechLocale } from '../voice-languages.mjs';
import type { Translate } from '../types.ts';

export interface Turn {
  text: string;
  reply: string;
  // The language the reply was written in.
  language: string;
}

interface Props {
  turns: Turn[];
  t: Translate;
}

// The conversation so far, kept scrolled to the latest reply.
export function Turns({ turns, t }: Props) {
  const list = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (list.current) list.current.scrollTop = list.current.scrollHeight;
  }, [turns]);
  return (
    <div className="turns" ref={list} role="log" aria-label={t('log')} aria-live="polite" tabIndex={0}>
      {turns.map((turn, index) => (
        <div className="turn" key={index}>
          <div className="utterance">
            <span className="speaker">{t('you')}</span>
            <p>{turn.text}</p>
          </div>
          <div className="reply">
            <span className="speaker">Rakt Khoj</span>
            <p lang={speechLocale(turn.language)}>{turn.reply}</p>
          </div>
        </div>
      ))}
    </div>
  );
}
