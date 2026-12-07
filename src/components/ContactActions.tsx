import { Navigation, Phone } from 'lucide-react';
import type { Translate } from '../types.ts';

interface Props {
  name: string;
  phone: string | null;
  place: string | null;
  t: Translate;
}

// Calling is the point of a result, so it is the largest control on the card.
// Directions open the visitor's maps app, which works out the distance without this app seeing their location.
export function ContactActions({ name, phone, place, t }: Props) {
  return (
    <div className="contact-actions">
      {phone && (
        <a className="call" href={'tel:' + phone.replace(/[^\d+]/g, '')}>
          <Phone size={20} aria-hidden="true" />
          <span className="call-text">
            <span>{t('callNow')}</span> <bdi dir="ltr">{phone}</bdi>
          </span>
          <span className="sr-only">, {name}</span>
        </a>
      )}
      {place && (
        <a
          className="directions"
          href={'https://www.google.com/maps/search/?api=1&query=' + encodeURIComponent(place)}
          target="_blank"
          rel="noreferrer"
        >
          <Navigation size={16} aria-hidden="true" />
          {t('directions')}
          <span className="sr-only">, {name}</span>
        </a>
      )}
    </div>
  );
}
