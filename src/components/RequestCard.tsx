import { Check, Droplet, LoaderCircle, Search, Volume2 } from 'lucide-react';
import { bloodLabel, dateRange, locationLabel } from '../replies.mjs';
import type { MissingField, Plan, Translate, UiKey } from '../types.ts';

export type Busy = 'interpret' | 'search' | null;

interface Props {
  plan: Plan | null;
  missing: MissingField[];
  demo: boolean;
  busy: Busy;
  search: () => void;
  replay: () => void;
  t: Translate;
  language: string;
}

// What the app understood, for the visitor to check before searching.
export function RequestCard({ plan, missing, demo, busy, search, replay, t, language }: Props) {
  const location = locationLabel(plan);
  const stock = !plan || plan.task === 'stock';
  const fields: [UiKey, string | number | null | undefined][] = stock
    ? [
        ['location', location],
        ['component', plan?.component],
        ['units', plan?.units],
        ['centreType', plan && t(plan.governmentOnly ? 'government' : 'all')],
      ]
    : [
        ['search', t(plan.task)],
        ['location', location],
        ...(plan.task === 'camps' ? [['dates', dateRange(plan, language)] as [UiKey, string]] : []),
      ];
  const ready = plan && !missing.length;

  return (
    <section className="panel request" aria-labelledby="request-title" aria-busy={busy === 'search'}>
      <div className="section-title">
        <h2 id="request-title" tabIndex={-1}>
          {t('review')}
        </h2>
        {plan && (
          <button
            className="icon-button"
            type="button"
            aria-label={t('readRequest')}
            title={t('readRequest')}
            onClick={replay}
          >
            <Volume2 size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      <p className="request-state" role="status">
        {ready && <Check size={16} aria-hidden="true" />}
        {t(ready ? 'ready' : plan ? 'complete' : 'waiting')}
      </p>
      {stock && (
        <div className="request-group">
          <div className="group-mark">
            {plan?.group ? bloodLabel(plan.group) : <Droplet size={23} strokeWidth={1.65} aria-hidden="true" />}
          </div>
          <div>
            <strong>{t('group')}</strong>
            {!plan?.group && <span className="small muted">{t('missing')}</span>}
          </div>
        </div>
      )}
      <dl className="facts">
        {fields.map(([label, value]) => (
          <div key={label}>
            <dt>{t(label)}</dt>
            <dd className={value ? undefined : 'muted'}>{value || '—'}</dd>
          </div>
        ))}
      </dl>
      {ready && stock && !plan.units && <p className="small muted">{t('noQuantity')}</p>}
      <div className="request-actions">
        <button className="primary" type="button" disabled={!ready || !!busy} onClick={search}>
          {busy === 'search' ? <LoaderCircle className="spin" size={17} /> : <Search size={17} />}
          {t(busy === 'search' ? 'searching' : demo ? 'confirmDemo' : 'confirm')}
        </button>
      </div>
    </section>
  );
}
