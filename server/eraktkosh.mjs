// Which public e-RaktKosh endpoints answer a search, in order of preference.
import { campDates, locationCodes, normalizeDiscovery, normalizeRows, sourceParams } from './domain.mjs';
import { isStockForm, normalizeStockForm, stockFormUrl } from './stock-form.mjs';

const PORTAL = 'https://eraktkosh.mohfw.gov.in/eraktkoshPortal/eraktkosh';
const minute = 60000;

export const sourceNames = ['stock-form', 'portal-stock', 'directory', 'camps'];

// ttl is how long an answer is reused. Stock changes quickly, so it is kept only briefly.
// maxStale is how old an answer may be when shown, clearly labelled, because every endpoint is failing.
// URLs carry search filters only. Camp plans must already have their dates.
export function sourcesFor(plan) {
  if (plan.task === 'stock') return [
    {
      name: 'stock-form', url: stockFormUrl(plan), ttl: minute, maxStale: 30 * minute, timeout: 5000, valid: isStockForm,
      centres: (data, now) => normalizeStockForm(data, plan, now).centres,
    },
    {
      name: 'portal-stock', url: `${PORTAL}/blood-availability?${sourceParams(plan)}`, ttl: minute, maxStale: 30 * minute, timeout: 5000,
      valid: Array.isArray, centres: (data, now) => normalizeRows(data, plan, now),
    },
  ];

  const { stateCode, districtCode } = locationCodes(plan);
  const params = new URLSearchParams({ stateCode });
  const camps = plan.task === 'camps';
  if (camps) {
    const { startDate, endDate } = plan.startDate && plan.endDate ? plan : campDates(plan);
    params.set('districtCode', districtCode || '-1');
    params.set('startDate', startDate);
    params.set('endDate', endDate);
  } else if (districtCode) {
    params.set('districtCode', districtCode);
  }
  return [{
    name: camps ? 'camps' : 'directory',
    url: `${PORTAL}/${camps ? 'camps/details' : 'bloodbanks'}?${params}`,
    ttl: camps ? 10 * minute : 60 * minute,
    maxStale: (camps ? 6 : 24) * 60 * minute,
    timeout: 15000,
    valid: Array.isArray,
    centres: data => normalizeDiscovery(data, plan),
  }];
}
