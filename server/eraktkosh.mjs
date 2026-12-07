// Which public e-RaktKosh endpoints answer a search, in order of preference.
import { campDates, locationCodes, normalizeDiscovery, normalizeRows, sourceParams } from './domain.mjs';
import { isStockForm, normalizeStockForm, stockFormUrl } from './stock-form.mjs';
/** @import { Listing, Plan } from '../src/types.ts' */

/**
 * One e-RaktKosh endpoint for one search.
 * @typedef {object} Source
 * @property {string} name One of sourceNames, for logs and the health check.
 * @property {string} url
 * @property {number} ttl Milliseconds an answer is reused.
 * @property {number} maxStale Milliseconds an answer may be shown, labelled, when every endpoint fails.
 * @property {number} timeout Milliseconds to wait for an answer.
 * @property {(data: any) => boolean} valid Whether the answer has the expected shape.
 * @property {(data: any, now: number) => Listing[]} centres The listings in a valid answer.
 */

const PORTAL = 'https://eraktkosh.mohfw.gov.in/eraktkoshPortal/eraktkosh';
const minute = 60000;

export const sourceNames = ['stock-form', 'portal-stock', 'directory', 'camps'];

// ttl is how long an answer is reused. Stock changes quickly, so it is kept only briefly.
// maxStale is how old an answer may be when shown, clearly labelled, because every endpoint is failing.
// URLs carry search filters only. Camp plans must already have their dates.
/**
 * @param {Plan} plan
 * @returns {Source[]}
 */
export function sourcesFor(plan) {
  if (plan.task === 'stock')
    return [
      {
        name: 'stock-form',
        url: stockFormUrl(plan),
        ttl: minute,
        maxStale: 30 * minute,
        timeout: 5000,
        valid: isStockForm,
        centres: (data, now) => normalizeStockForm(data, plan, now).centres,
      },
      {
        name: 'portal-stock',
        url: `${PORTAL}/blood-availability?${sourceParams(plan)}`,
        ttl: minute,
        maxStale: 30 * minute,
        timeout: 5000,
        valid: Array.isArray,
        centres: (data, now) => normalizeRows(data, plan, now),
      },
    ];

  const { stateCode, districtCode } = locationCodes(plan);
  const params = new URLSearchParams({ stateCode });
  const camps = plan.task === 'camps';
  if (camps) {
    const { startDate, endDate } = plan.startDate && plan.endDate ? plan : campDates(plan);
    params.set('districtCode', districtCode || '-1');
    params.set('startDate', /** @type {string} */ (startDate));
    params.set('endDate', /** @type {string} */ (endDate));
  } else if (districtCode) {
    params.set('districtCode', districtCode);
  }
  return [
    {
      name: camps ? 'camps' : 'directory',
      url: `${PORTAL}/${camps ? 'camps/details' : 'bloodbanks'}?${params}`,
      ttl: camps ? 10 * minute : 60 * minute,
      maxStale: (camps ? 6 : 24) * 60 * minute,
      timeout: 15000,
      valid: Array.isArray,
      centres: (data) => normalizeDiscovery(data, plan),
    },
  ];
}
