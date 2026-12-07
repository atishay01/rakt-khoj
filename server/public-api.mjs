// The public API: GET /api/v1/… with an API key from the admin area. Structured filters only, so it
// never spends the Groq quota. Described in server/openapi.json, served at /api/v1/openapi.json.
import { readFileSync } from 'node:fs';
import { catalog, componentNames, groups, missingFields, validatePlan } from './domain.mjs';
import { httpError, json } from './http.mjs';
import { search } from './search.mjs';
import { SourceError } from './upstream.mjs';
/** @import { IncomingMessage, ServerResponse } from 'node:http' */
/** @import { ApiKeys } from './api-keys.mjs' */
/** @import { Upstream } from './upstream.mjs' */
/** @import { Plan, Task } from '../src/types.ts' */

const openapi = readFileSync(new URL('./openapi.json', import.meta.url), 'utf8');
export const notice =
  'Unofficial. Not affiliated with e-RaktKosh. Stock is as reported by blood centres and can be out of date: call the centre before travelling.';

/** @type {Record<string, { task: Task, params: string[] }>} */
const searches = {
  '/api/v1/stock': { task: 'stock', params: ['state', 'district', 'group', 'component', 'units', 'governmentOnly'] },
  '/api/v1/centres': { task: 'directory', params: ['state', 'district'] },
  '/api/v1/camps': { task: 'camps', params: ['state', 'district', 'startDate', 'endDate'] },
};
export const publicRoutes = ['/api/v1/openapi.json', '/api/v1/catalog', ...Object.keys(searches)];

/** @param {string} value */
const groupKey = (value) =>
  value
    .toUpperCase()
    .replace(/\s+/g, '')
    .replace(/POS(ITIVE)?$/, '+')
    .replace(/NEG(ATIVE)?$/, '-')
    .replace(/VE$/, '');

/**
 * The catalogue's name for a blood group written as A+, A+Ve, Apos, ab-, Oh+ and so on.
 * @param {string} value
 */
function bloodGroup(value) {
  const found = groups.find((group) => groupKey(group) === groupKey(value));
  if (found) return found;
  throw httpError(
    400,
    'Unknown blood group. Use A+, A-, B+, B-, AB+, AB-, O+, O-, Oh+ or Oh-, and write + as %2B in a URL (or use Apos, Aneg).',
  );
}

/**
 * A plan from the query string, checked like any other search.
 * @param {Task} task
 * @param {string[]} allowed
 * @param {URLSearchParams} query
 */
function planFrom(task, allowed, query) {
  const unknown = [...query.keys()].filter((name) => !allowed.includes(name));
  if (unknown.length)
    throw httpError(400, `Unknown parameter: ${unknown[0]}. This endpoint takes ${allowed.join(', ')}.`);
  /** @type {Record<string, unknown>} */
  const input = { task };
  for (const name of ['state', 'district', 'startDate', 'endDate']) input[name] = query.get(name) || null;
  const group = query.get('group');
  if (group) input.group = bloodGroup(group);
  const component = query.get('component');
  if (component) {
    input.component = componentNames.find((name) => name.toLowerCase() === component.trim().toLowerCase());
    if (!input.component) throw httpError(400, 'Unknown component. GET /api/v1/catalog lists them.');
  }
  const units = query.get('units');
  if (units) input.units = /^\d+$/.test(units) ? Number(units) : NaN;
  const governmentOnly = query.get('governmentOnly');
  if (governmentOnly) {
    if (!['true', 'false'].includes(governmentOnly)) throw httpError(400, 'governmentOnly must be true or false.');
    input.governmentOnly = governmentOnly === 'true';
  }
  try {
    return validatePlan(input);
  } catch (error) {
    throw httpError(400, /** @type {Error} */ (error).message);
  }
}

/**
 * @param {Plan} plan
 */
function query(plan) {
  const { task, state, district, group, component, units, governmentOnly, startDate, endDate } = plan;
  if (task === 'stock') return { state, district, group, component, units, governmentOnly };
  if (task === 'camps') return { state, district, startDate, endDate };
  return { state, district };
}

/**
 * @param {object} options
 * @param {ApiKeys} options.apiKeys
 * @param {Upstream} options.upstream
 * @param {(req: IncomingMessage, res: ServerResponse) => boolean} options.rateLimit Per visitor, for calls without a working key.
 */
export function createPublicApi({ apiKeys, upstream, rateLimit }) {
  /**
   * @param {IncomingMessage} req
   * @param {ServerResponse} res
   * @param {URL} url
   */
  return async function publicApi(req, res, url) {
    // Keys travel in a header, never in a cookie, so any site may call the API.
    res.setHeader('Access-Control-Allow-Origin', '*');
    if (req.method === 'OPTIONS') {
      res.writeHead(204, {
        'Access-Control-Allow-Methods': 'GET',
        'Access-Control-Allow-Headers': 'Authorization, X-API-Key',
        'Access-Control-Max-Age': '86400',
      });
      return res.end();
    }
    if (req.method !== 'GET') return json(res, 405, { error: 'The API only answers GET.' }, { Allow: 'GET' });
    if (url.pathname === '/api/v1/openapi.json') {
      res.writeHead(200, {
        'Content-Type': 'application/json; charset=utf-8',
        'Cache-Control': 'public, max-age=3600',
      });
      return res.end(openapi);
    }

    const header = String(req.headers.authorization || '');
    const secret = header.startsWith('Bearer ') ? header.slice(7).trim() : String(req.headers['x-api-key'] || '');
    const key = secret ? await apiKeys.authenticate(secret) : null;
    if (!key) {
      if (rateLimit(req, res)) return;
      return json(
        res,
        401,
        {
          error: secret
            ? 'This API key is not valid or was revoked.'
            : 'Send your API key as Authorization: Bearer <key>.',
        },
        { 'WWW-Authenticate': 'Bearer' },
      );
    }
    const wait = await apiKeys.use(key);
    if (wait) {
      return json(
        res,
        429,
        {
          error:
            wait > 60 ? "This key's daily limit is used up. It resets at 00:00 UTC." : 'Too many calls this minute.',
        },
        { 'Retry-After': String(wait) },
      );
    }

    if (url.pathname === '/api/v1/catalog') {
      return json(res, 200, {
        data: {
          states: catalog.states.map((state) => ({
            name: state.stateName,
            districts: state.districts.map((district) => district.districtName),
          })),
          groups,
          components: componentNames,
        },
        meta: { notice },
      });
    }
    const endpoint = searches[url.pathname];
    if (!endpoint) return json(res, 404, { error: 'Endpoint not found. See /api/v1/openapi.json.' });
    const plan = planFrom(endpoint.task, endpoint.params, url.searchParams);
    const missing = missingFields(plan);
    if (missing.length) return json(res, 400, { error: `Missing: ${missing.join(', ')}.`, missing });

    let result;
    try {
      result = await search(plan, false, upstream);
    } catch (error) {
      if (!(error instanceof SourceError)) throw error;
      return json(res, 502, { error: 'e-RaktKosh could not be reached. Please try again later.' });
    }
    return json(res, 200, {
      data: result.centres,
      meta: {
        query: query(result.plan),
        source: 'e-RaktKosh',
        fetchedAt: result.fetchedAt,
        // An older answer, given because e-RaktKosh is not answering now.
        stale: Boolean(result.stale),
        notice,
      },
    });
  };
}
