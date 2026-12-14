// Small helpers shared by the server's routes.
/** @import { IncomingMessage, ServerResponse, OutgoingHttpHeaders } from 'node:http' */
/** @import { HttpError } from './groq-json.mjs' */

/**
 * @param {ServerResponse} res
 * @param {number} status
 * @param {unknown} data
 * @param {OutgoingHttpHeaders} [headers]
 */
export function json(res, status, data, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(data));
}

/**
 * An error whose message is safe to show, answered with the given status.
 * @param {number} status
 * @param {string} message
 */
export function httpError(status, message) {
  const error = /** @type {HttpError} */ (new Error(message));
  error.status = status;
  return error;
}

/**
 * The request's JSON body. It comes from the visitor, so every field must be checked before use.
 * @param {IncomingMessage} req
 * @returns {Promise<any>}
 */
export async function body(req) {
  let size = 0;
  const chunks = [];
  for await (const chunk of req) {
    size += chunk.length;
    if (size > 100000) throw new Error('Request too large. Please use a shorter dictation.');
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString());
  } catch {
    throw new Error('Invalid request. Please retry.');
  }
}

/**
 * The request's cookies by name.
 * @param {IncomingMessage} req
 */
export function cookies(req) {
  /** @type {Record<string, string>} */
  const found = {};
  for (const part of String(req.headers.cookie || '').split(';')) {
    const at = part.indexOf('=');
    if (at > 0) found[part.slice(0, at).trim()] = part.slice(at + 1).trim();
  }
  return found;
}
