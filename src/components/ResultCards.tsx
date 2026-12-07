import { CalendarDays, Clock3, MapPin } from 'lucide-react';
import { formatDate, formatTime, locationLabel } from '../replies.mjs';
import type { Camp, DirectoryCentre, Plan, StockCentre, Translate } from '../types.ts';
import { ContactActions } from './ContactActions.tsx';

interface CentreProps {
  centre: StockCentre;
  demo: boolean;
  units: number | null;
  t: Translate;
  language: string;
}

// One blood centre's reported stock.
export function CentreCard({ centre, demo, units, t, language }: CentreProps) {
  const stock = centre.stock === null ? t('unknownStock') : centre.stock === 0 ? t('noStock') : null;
  const warnings = centre.warnings.flatMap((warning) => {
    if (warning === 'Source marks this as a demo or test listing.') return [t('warningTest')];
    if (warning === 'Source contains an invalid stock value.') return [t('warningInvalid')];
    return [];
  });
  return (
    <article className="centre">
      <div className="centre-main">
        <p className="small muted category">{centre.category}</p>
        <h2>{centre.name}</h2>
        <p className="address">
          <MapPin size={16} aria-hidden="true" />
          {centre.address}
        </p>
        <p className="stamp">
          <Clock3 size={16} aria-hidden="true" />
          {centre.updatedAt
            ? `${formatTime(centre.updatedAt, language)} IST · ${t(centre.freshness)}`
            : t('noReportTime')}
        </p>
        {warnings.length > 0 && (
          <ul className="issues">
            {warnings.map((warning) => (
              <li key={warning}>{warning}</li>
            ))}
          </ul>
        )}
      </div>
      <div className="centre-stock">
        {stock ? (
          <strong>{stock}</strong>
        ) : (
          <span className="stock-count">
            <strong>{centre.stock}</strong>
            {t(centre.stock === 1 ? 'reportedUnit' : 'reportedUnits')}
          </span>
        )}
        {centre.stock !== null && centre.stock > 0 && units && centre.stock < units && (
          <p className="small muted">{t('below')}</p>
        )}
        {!demo && !centre.suspicious && (
          <ContactActions
            name={centre.name}
            phone={centre.phone}
            t={t}
            place={centre.address === 'Address not supplied' ? null : `${centre.name}, ${centre.address}`}
          />
        )}
      </div>
    </article>
  );
}

interface DiscoveryProps {
  centre: DirectoryCentre | Camp;
  plan: Plan;
  demo: boolean;
  t: Translate;
  language: string;
}

// A blood centre's contact details or a donation camp.
export function DiscoveryCard({ centre, plan, demo, t, language }: DiscoveryProps) {
  const camp = plan.task === 'camps' ? (centre as Camp) : null;
  const spot = camp ? camp.venue : centre.name;
  const place = spot && [spot, plan.district, plan.state].filter(Boolean).join(', ');
  return (
    <article className="centre">
      <div className="centre-heading">
        <h2>{centre.name}</h2>
      </div>
      {camp ? (
        <>
          <p className="stamp">
            <CalendarDays size={16} aria-hidden="true" />
            {formatDate(camp.date, language)}
            {camp.time && ` · ${camp.time} IST`}
          </p>
          {camp.venue && (
            <p className="address">
              <MapPin size={16} aria-hidden="true" />
              {camp.venue}
            </p>
          )}
          {camp.host && (
            <p className="small muted">
              {t('centre')} · {camp.host}
            </p>
          )}
        </>
      ) : (
        <p className="address">
          <MapPin size={16} aria-hidden="true" />
          {locationLabel(plan)}
        </p>
      )}
      {!demo && !centre.phone && <p className="small muted">{t('noPhone')}</p>}
      {!demo && <ContactActions name={centre.name} phone={centre.phone} place={place} t={t} />}
    </article>
  );
}
