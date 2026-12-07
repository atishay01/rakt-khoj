// Low-data mode skips the voice download. The visitor's own choice wins; otherwise follow the connection.
const key = 'rakt-khoj.low-data';

/** @typedef {{ saveData?: boolean, effectiveType?: string }} Connection */

/**
 * @param {Pick<Storage, 'getItem'>} [storage]
 * @param {Connection} [connection] The Network Information API, where the browser has it.
 */
export function initialLowData(
  storage,
  connection = /** @type {{ connection?: Connection } | undefined} */ (globalThis.navigator)?.connection,
) {
  try {
    const choice = (storage ?? globalThis.localStorage).getItem(key);
    if (choice === 'on' || choice === 'off') return choice === 'on';
  } catch {}
  return Boolean(connection?.saveData || /2g$/.test(connection?.effectiveType || ''));
}

/**
 * @param {boolean} value
 * @param {Pick<Storage, 'setItem'>} [storage]
 */
export function rememberLowData(value, storage) {
  try {
    (storage ?? globalThis.localStorage).setItem(key, value ? 'on' : 'off');
  } catch {}
}
