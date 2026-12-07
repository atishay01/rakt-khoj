import { CircleAlert, Info, Volume2 } from 'lucide-react';
import { official } from '../api.ts';
import { bloodLabel, dateRange, formatTime, locationLabel } from '../replies.mjs';
import type { Camp, DirectoryCentre, SearchResult, StockCentre, Translate, UiKey } from '../types.ts';
import { CentreCard, DiscoveryCard } from './ResultCards.tsx';

interface Props {
  result: SearchResult;
  replay: () => void;
  forget: () => void;
  t: Translate;
  language: string;
}

export function Results({ result, replay, forget, t, language }: Props) {
  const demo = result.source === 'demo';
  const { plan, centres } = result;
  const stock = plan.task === 'stock';
  const details = stock
    ? [locationLabel(plan), bloodLabel(plan.group), plan.component]
    : [locationLabel(plan), plan.task === 'camps' ? dateRange(plan, language) : null].filter(Boolean);
  const notice = t(demo ? 'fictional' : (`${plan.task}Note` as UiKey));
  return (
    <section className="results" aria-labelledby="results-title">
      <div className="section-title results-title">
        <div>
          <h1 id="results-title" tabIndex={-1}>
            {t(stock ? 'results' : plan.task)}
          </h1>
          <p className="muted">{details.join(' · ')}</p>
        </div>
        <div className="result-actions">
          <span className={demo ? 'demo-label' : 'small muted'}>{t(demo ? 'fictional' : 'source')}</span>
          <button
            className="icon-button"
            type="button"
            aria-label={t('readResults')}
            title={t('readResults')}
            onClick={replay}
          >
            <Volume2 size={18} aria-hidden="true" />
          </button>
        </div>
      </div>
      {!demo && (
        <div className="result-note">
          <Info size={18} aria-hidden="true" />
          <div>
            {notice}{' '}
            <a href={official[plan.task]} target="_blank" rel="noreferrer">
              {t('viewSource')}
            </a>
            .
          </div>
        </div>
      )}
      {(result.stale || result.saved) && (
        <div className="result-note stale-note" role="status">
          <CircleAlert size={18} aria-hidden="true" />
          <div>{t('savedNote')}</div>
        </div>
      )}
      <div className="result-meta">
        <strong>{t(centres.length === 1 ? 'listing' : 'listings', { count: centres.length })}</strong>
        {!demo && (
          <span className="small muted">{t('retrieved', { time: formatTime(result.fetchedAt, language) })}</span>
        )}
      </div>
      {centres.length ? (
        <div className={stock ? 'centre-grid stock-list' : 'centre-grid'}>
          {centres.map((centre, index) =>
            stock ? (
              <CentreCard
                key={centre.id + ':' + index}
                centre={centre as StockCentre}
                demo={demo}
                units={plan.units}
                t={t}
                language={language}
              />
            ) : (
              <DiscoveryCard
                key={centre.id + ':' + index}
                centre={centre as DirectoryCentre | Camp}
                demo={demo}
                plan={plan}
                t={t}
                language={language}
              />
            ),
          )}
        </div>
      ) : (
        <p className="empty">{t(plan.task === 'camps' ? 'noCamps' : 'noCentres')}</p>
      )}
      {!demo && (
        <button type="button" className="text-button" onClick={forget}>
          {t('forgetSaved')}
        </button>
      )}
    </section>
  );
}
