// The last live results, kept on this device so contacts stay reachable without a connection.
// Only public listings and the search filters are stored: no dictation, names or IDs.
/** @import { Camp, SearchResult, StockCentre } from './types.ts' */
const key = 'rakt-khoj.last-results';
const day = 86400000;
/** @param {number} now */
const indiaDate = (now) => new Date(now + 19800000).toISOString().slice(0, 10);
/** @param {Storage | undefined} storage */
const device = (storage) => storage ?? globalThis.localStorage;

/**
 * @param {SearchResult} result
 * @param {Storage} [storage]
 * @returns {boolean} Whether the result was kept.
 */
export function saveResult(result, storage) {
  if (result.source !== 'live' || !result.centres.length) return false;
  const { source, fetchedAt, plan, centres } = result;
  try {
    device(storage).setItem(key, JSON.stringify({ source, fetchedAt, plan, centres }));
    return true;
  } catch {
    return false;
  }
}

/** @param {Storage} [storage] */
export function forgetResult(storage) {
  try {
    device(storage).removeItem(key);
  } catch {}
}

// Anything older than a day is deleted. Ages and camp dates are judged again at the time of reading.
/**
 * @param {Storage} [storage]
 * @returns {SearchResult | null}
 */
export function loadResult(storage, now = Date.now()) {
  try {
    /** @type {SearchResult | null} */
    const saved = JSON.parse(device(storage).getItem(key) ?? 'null');
    if (!saved) return null;
    const age = now - Date.parse(saved.fetchedAt);
    let centres = Array.isArray(saved.centres) && saved.source === 'live' && age <= day ? saved.centres : [];
    if (saved.plan?.task === 'stock') {
      centres = /** @type {StockCentre[]} */ (centres).map((centre) =>
        centre.updatedAt && now - Date.parse(centre.updatedAt) > day ? { ...centre, freshness: 'old' } : centre,
      );
    }
    if (saved.plan?.task === 'camps')
      centres = /** @type {Camp[]} */ (centres).filter((centre) => centre.date >= indiaDate(now));
    if (!centres.length) {
      forgetResult(storage);
      return null;
    }
    return { ...saved, centres, saved: true };
  } catch {
    return null;
  }
}
