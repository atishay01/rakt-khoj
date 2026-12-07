// Order of preference for live stock: a fresh server answer, then the browser asking
// e-RaktKosh itself, then the server's older answer. The server's error is the one reported.
/** @import { SearchResult } from './types.ts' */

/**
 * @param {() => Promise<SearchResult>} server
 * @param {() => Promise<SearchResult>} direct
 * @returns {Promise<SearchResult>}
 */
export async function freshestStock(server, direct) {
  let older;
  let failure;
  try {
    const reply = await server();
    if (!reply.stale) return reply;
    older = reply;
  } catch (error) {
    failure = error;
  }
  try {
    return await direct();
  } catch {
    if (older) return older;
    throw failure;
  }
}
