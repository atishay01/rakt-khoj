// The request behind the official e-RaktKosh stock form. The server and the browser fallback share it.
import { normalizeRows, sourceParams } from './domain.mjs';
/** @import { Plan, SearchResult } from '../src/types.ts' */

const endpoint = 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt';
/** @type {Record<string, string>} */
const entities = { amp: '&', nbsp: ' ', quot: '"', apos: "'", '#39': "'" };
/** @param {unknown} value */
const plainText = (value) =>
  String(value ?? '')
    .replace(/<[^>]+>/g, '')
    .replace(/&(amp|nbsp|quot|apos|#39);/g, (_, entity) => entities[entity])
    .trim();

/** @param {Plan} plan */
export function stockFormUrl(plan) {
  const source = sourceParams(plan);
  const query = new URLSearchParams({
    hmode: 'GETNEARBYSTOCKDETAILS',
    stateCode: String(source.get('stateCode')),
    districtCode: String(source.get('districtId')),
    bloodGroup: 'all',
    bloodComponent: String(source.get('componentId')),
    lang: '0',
  });
  return `${endpoint}?${query}`;
}

/**
 * @param {any} payload
 * @returns {payload is { data: unknown[][] }}
 */
export const isStockForm = (payload) =>
  Array.isArray(payload?.data) &&
  payload.data.every((/** @type {unknown} */ row) => Array.isArray(row) && row.length >= 5);

/**
 * @param {unknown} payload
 * @param {Plan} plan
 * @returns {SearchResult}
 */
export function normalizeStockForm(payload, plan, now = Date.now()) {
  if (!isStockForm(payload)) throw new Error('e-RaktKosh returned an unexpected stock response.');
  const rows = payload.data.map(([id, centre, category, availability, date]) => {
    const [name, address, ...contact] = String(centre ?? '')
      .split(/<br\s*\/?>/i)
      .map(plainText);
    return {
      hospitalCode: id,
      hospitalname: name,
      hospitaladd: address,
      hospitalcontact: contact.join(' '),
      hospitalType: category === 'null' ? null : plainText(category),
      entrydate: plainText(date),
      components: { [String(plan.component)]: { available_WithQty: plainText(availability) } },
    };
  });
  return { source: 'live', fetchedAt: new Date(now).toISOString(), plan, centres: normalizeRows(rows, plan, now) };
}
