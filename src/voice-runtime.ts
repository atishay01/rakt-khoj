import * as ort from 'onnxruntime-web/wasm';
import mjs from 'onnxruntime-web/ort-wasm-simd-threaded.mjs?url';
import wasm from 'onnxruntime-web/ort-wasm-simd-threaded.wasm?url';

const wasmPaths = {
  mjs: new URL(mjs, globalThis.location.href).href,
  wasm: new URL(wasm, globalThis.location.href).href,
};

export { ort, wasmPaths };
