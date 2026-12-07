// Low-data mode skips the voice download. The visitor's own choice wins; otherwise follow the connection.
const key = 'rakt-khoj.low-data';

export function initialLowData(storage, connection = globalThis.navigator?.connection) {
  try {
    const choice = (storage ?? globalThis.localStorage).getItem(key);
    if (choice === 'on' || choice === 'off') return choice === 'on';
  } catch {}
  return Boolean(connection?.saveData || /2g$/.test(connection?.effectiveType || ''));
}

export function rememberLowData(value, storage) {
  try { (storage ?? globalThis.localStorage).setItem(key, value ? 'on' : 'off'); } catch {}
}
