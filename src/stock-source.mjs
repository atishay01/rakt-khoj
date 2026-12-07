// Browser-side stock lookup, used when our server cannot answer.
import { normalizeStockForm, stockFormUrl } from '../server/stock-form.mjs';

export { normalizeStockForm };

/** @import { Plan } from './types.ts' */

/**
 * @param {Plan} plan
 * @param {typeof fetch} [request]
 */
export async function searchPublicStock(plan, request = fetch) {
  const response = await request(stockFormUrl(plan), {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.timeout(7500),
  });
  if (!response.ok) throw new Error('e-RaktKosh stock lookup failed.');
  return normalizeStockForm(await response.json(), plan);
}
