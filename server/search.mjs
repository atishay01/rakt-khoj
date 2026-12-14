// Runs a checked search against e-RaktKosh, or against the demo data.
import { campDates, demoRows, discoveryDemoRows, missingFields, normalizeDiscovery, normalizeRows } from './domain.mjs';
import { sourcesFor } from './eraktkosh.mjs';
/** @import { Listing, Plan, SearchResult } from '../src/types.ts' */
/** @import { Upstream } from './upstream.mjs' */

/**
 * @param {Plan} plan
 * @param {boolean} demo
 * @param {Upstream} upstream
 * @returns {Promise<SearchResult>}
 */
export async function search(plan, demo, upstream) {
  if (missingFields(plan).length) throw new Error('Please confirm the required search details.');
  if (plan.task === 'camps') plan = { ...plan, ...campDates(plan) };
  /**
   * @param {'live' | 'demo'} source
   * @param {number} fetchedAt
   * @param {Listing[]} centres
   * @returns {SearchResult}
   */
  const result = (source, fetchedAt, centres) => ({
    source,
    fetchedAt: new Date(fetchedAt).toISOString(),
    plan,
    centres,
  });

  if (demo) {
    return result(
      'demo',
      Date.now(),
      plan.task === 'stock'
        ? normalizeRows(demoRows(/** @type {string} */ (plan.component)), plan)
        : normalizeDiscovery(discoveryDemoRows(plan), plan),
    );
  }

  let failure;
  for (const source of sourcesFor(plan)) {
    try {
      const { data, fetchedAt } = await upstream.get(source);
      return result('live', fetchedAt, source.centres(data, Date.now()));
    } catch (error) {
      failure = error;
    }
  }
  // Every endpoint failed. An older answer, labelled as such, is more use than an error.
  for (const source of sourcesFor(plan)) {
    const old = upstream.stale(source);
    if (old) return { ...result('live', old.fetchedAt, source.centres(old.data, Date.now())), stale: true };
  }
  throw failure;
}
