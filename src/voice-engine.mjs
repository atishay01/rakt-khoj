import { languageById } from './voice-languages.mjs';
/** @import { NinadaVoice } from 'ninada' */
/** @import { VoiceProgress } from './types.ts' */
/** @typedef {{ engine: NinadaVoice, cached: boolean }} LoadedVoice */

const revision = '25143ee2842dd7bd9e2955b94797d43590ca676e';
const cacheName = 'rakt-khoj-ninada-v5.1.2';
const mirrored = new Set(['en', 'hi', 'kn', 'ml', 'sa', 'ta', 'te']);
/** @type {Record<string, number>} */
const sizes = {
  bn: 29279760,
  en: 29280152,
  gu: 29284464,
  hi: 29283680,
  kn: 29276818,
  ml: 29279956,
  mr: 29288386,
  or: 29278584,
  pa: 29276818,
  sa: 29288386,
  ta: 29272114,
  te: 29281720,
};
/** @type {Record<string, string>} */
const hashes = {
  bn: 'e37659535ad6c7313af0f896319f3c734a67405bb854289cd0b9fad168f27e89',
  en: 'ee8840fe000fed659ddf916f8a070f42b07a6a6c234e5d13209d53c025a95652',
  gu: '4cd8d5630a441f0b8334719ad1c6f05d260ba0bafe67aa3253105ba474ad4836',
  hi: 'c4caca31b52c26989a847767b212109b3a8c9aa56ebb8ab78198f8d893378867',
  kn: 'f55899040f6d8afd84607f7adb06244dd26802135fc5820a7253d13c7e461b2c',
  ml: '7c5adb30b9812052c9c5ee1b3730772850cedd763f650b03270eb0011e1b4fa5',
  mr: '574c4562b6a800c79c1d674207e724f5168a54de7bd103e392c82278199d364d',
  or: 'a776c6fb1fd3453233971f9ba0b83e3047e332f3c30dcc2d96813ed3fc09173e',
  pa: 'fa9f7550f6df13beeac9f9e06282664f735074299576cf365841c3125bec648a',
  sa: '4e5b9aa10c53fb76959dbec03fb1dc014cc704435f8dffabf7a923056abcd1b6',
  ta: '81c9b6edd6fec9e6eeb6fd968101e6b2f540a3a5b62a933063cb7b29ac04c54a',
  te: 'c81240880ee02af0fcb584c68c670b3139f78688b33c09b8e459eced84381902',
};
/** @type {Record<string, [number, string]>} */
const mobileModels = {
  bn: [22735138, '5d1f5072041c50a0b525f2c1b9565df8ae7d4ed76df5ed3509968bead61b7c0c'],
  en: [22735530, '078fb0d70d5d332f69c7986494a50e1a0fcf30a8a1a2fce02e3e02f1df3d47f6'],
  gu: [22739842, '012604cb30b155084f09b817ece06d1c2bf447df894eb40f83e16c7d8fe19641'],
  hi: [22739058, '8db74fa920214ddb197cc512a3572b2a1252f499019a281c6ecaa434f73b9564'],
  kn: [22732196, '771e6f42fec5613b311fb422f69af8496294090730627913372bdd9b9ccfd5ab'],
  ml: [22735334, '31efb32e879339ec5431bcd374ea5d37414ff360e5a63fee1cf8b404716abc54'],
  mr: [22743764, 'ad785c4173255de39eacc8b7442ef13188f7b9db2c272ac4d5a0ebfd6a11ba7e'],
  or: [22733962, 'aedac11174e42e69d2d1406ffea47879d8e19637b88f14984115861fb9b4c969'],
  pa: [22732196, 'ecf2b3df620ca0cdc55242423e32cda4a6e0d792834496d8724bfbb1f072188c'],
  sa: [22743764, '8a68160d7c762bb01bccec637a135bd08a00c76ef993f74bfb37ba0f78f65787'],
  ta: [22727492, '6ba7936b46d47e885c9597f22d42f58fad97ee4919ef73db9f69debca1860d63'],
  te: [22737098, 'a63d1f24d0f4f4110959298c3819b63a0a85b0fa12f7fc46b3538d41afb126ab'],
};

/**
 * @param {ArrayBuffer} bytes
 * @param {number} size
 * @param {string} hash SHA-256 in hex.
 */
async function verified(bytes, size, hash) {
  if (bytes.byteLength !== size) return false;
  const digest = await crypto.subtle.digest('SHA-256', bytes);
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, '0')).join('') === hash;
}

/**
 * Downloads a Ninada voice model, or reads it from the cache, and checks its size and hash.
 * @param {string} code The Ninada model code, such as hi.
 * @param {AbortSignal} signal
 * @param {(progress: VoiceProgress) => void} [progress]
 * @param {number} [downloadTimeout] Milliseconds; by default it depends on the server.
 * @param {boolean} [mobile] Use the smaller model built for phones.
 * @returns {Promise<{ bytes: ArrayBuffer, cached: boolean }>}
 */
export async function getWeights(code, signal, progress = () => {}, downloadTimeout, mobile = false) {
  const dir = mobile ? 'onnx_mobile' : 'onnx';
  const [total, hash] = mobile ? mobileModels[code] : [sizes[code], hashes[code]];
  const pinned = `https://huggingface.co/gnumanth/ninada/resolve/${revision}/${dir}/${code}.onnx`;
  let cache;
  try {
    cache = await globalThis.caches?.open(cacheName);
    const hit = await cache?.match(pinned);
    if (hit) {
      const bytes = await hit.arrayBuffer();
      if (await verified(bytes, total, hash)) return { bytes, cached: true };
      await cache.delete(pinned);
    }
  } catch {
    cache = null;
  }
  const mirror = `https://hemanth.github.io/ninada/models/${code}.onnx?v=5.1.2`;
  for (const url of !mobile && mirrored.has(code) ? [mirror, pinned] : [pinned]) {
    try {
      const timeout = downloadTimeout ?? (url === pinned ? 65000 : 24000);
      const response = await fetch(url, { signal: AbortSignal.any([signal, AbortSignal.timeout(timeout)]) });
      if (!response.ok) continue;
      if (!response.body) continue;
      const reader = response.body.getReader();
      const chunks = [];
      let loaded = 0;
      let lastUpdate = 0;
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        loaded += value.byteLength;
        if (loaded > total) {
          await reader.cancel();
          throw new Error('The voice model exceeds the expected size.');
        }
        chunks.push(value);
        if (performance.now() - lastUpdate > 100 || loaded === total) {
          lastUpdate = performance.now();
          progress({ stage: 'download', loaded, total });
        }
      }
      const bytes = await new Blob(chunks).arrayBuffer();
      progress({ stage: 'prepare' });
      if (!(await verified(bytes, total, hash))) continue;
      let cached = false;
      try {
        if (cache) {
          await cache.put(pinned, new Response(bytes));
          cached = true;
        }
      } catch {}
      return { bytes, cached };
    } catch {
      signal.throwIfAborted();
    }
  }
  throw new Error('The voice model download could not be verified or completed.');
}

/**
 * @param {string} language A language with a Ninada model.
 * @param {AbortSignal} signal
 * @param {(progress: VoiceProgress) => void} progress
 * @returns {Promise<LoadedVoice>}
 */
export async function loadVoice(language, signal, progress) {
  const code = /** @type {string} */ (languageById[language].model);
  const [{ default: ninada }, { ort, wasmPaths }, { bytes, cached }] = await Promise.all([
    import('ninada'),
    import('./voice-runtime.ts'),
    getWeights(code, signal, progress, undefined, true).catch(() => {
      signal.throwIfAborted();
      return getWeights(code, signal, progress);
    }),
  ]);
  progress({ stage: 'prepare' });
  signal.throwIfAborted();
  ort.env.wasm.numThreads = 1;
  ort.env.wasm.wasmPaths = wasmPaths;
  const engine = await ninada({ model: bytes, lang: code, ort, providers: ['wasm'], cache: true });
  if (!engine.isNeural || signal.aborted) {
    await engine.dispose();
    signal.throwIfAborted();
    throw new Error('The neural voice could not load.');
  }
  return { engine, cached };
}
