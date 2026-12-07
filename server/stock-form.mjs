// The request behind the official e-RaktKosh stock form. The server and the browser fallback share it.
import { normalizeRows, sourceParams } from './domain.mjs';

const endpoint = 'https://www.eraktkosh.mohfw.gov.in/BLDAHIMS/bloodbank/nearbyBB.cnt';
const entities = { amp: '&', nbsp: ' ', quot: '"', apos: "'", '#39': "'" };
const plainText = (value) => String(value ?? '').replace(/<[^>]+>/g, '')
  .replace(/&(amp|nbsp|quot|apos|#39);/g, (_, entity) => entities[entity]).trim();

export function stockFormUrl(plan) {
  const source = sourceParams(plan);
  const query = new URLSearchParams({
    hmode: 'GETNEARBYSTOCKDETAILS', stateCode: source.get('stateCode'),
    districtCode: source.get('districtId'), bloodGroup: 'all',
    bloodComponent: source.get('componentId'), lang: '0',
  });
  return `${endpoint}?${query}`;
}

export const isStockForm = payload =>
  Array.isArray(payload?.data) && payload.data.every(row => Array.isArray(row) && row.length >= 5);

export function normalizeStockForm(payload, plan, now = Date.now()) {
  if (!isStockForm(payload)) throw new Error('e-RaktKosh returned an unexpected stock response.');
  const rows = payload.data.map(([id, centre, category, availability, date]) => {
    const [name, address, ...contact] = String(centre ?? '').split(/<br\s*\/?>/i).map(plainText);
    return {
      hospitalCode: id,
      hospitalname: name,
      hospitaladd: address,
      hospitalcontact: contact.join(' '),
      hospitalType: category === 'null' ? null : plainText(category),
      entrydate: plainText(date),
      components: { [plan.component]: { available_WithQty: plainText(availability) } },
    };
  });
  return { source: 'live', fetchedAt: new Date(now).toISOString(), plan, centres: normalizeRows(rows, plan, now) };
}
