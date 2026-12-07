import { mkdir, writeFile } from 'node:fs/promises';
import * as ort from 'onnxruntime-web/wasm';
import ninada from 'ninada';
import { getWeights } from '../src/voice-engine.mjs';
import { voiceLanguages } from '../src/voice-languages.mjs';
import { confirmationCue, normalizeVoiceText, readRequest, retryReply } from '../src/replies.mjs';
import { emptyPlan } from '../server/domain.mjs';
/** @import { MissingField } from '../src/types.ts' */

ort.env.wasm.numThreads = 1;
const args = process.argv.slice(2);
const selected = args.filter((arg) => !arg.startsWith('--'));
const fields = args.includes('--confirmation-only')
  ? ['confirm']
  : args.includes('--retry-only')
    ? ['retry']
    : ['state', 'district', 'group', 'component', 'retry', 'confirm'];
const languages = voiceLanguages.filter((item) => item.model && (!selected.length || selected.includes(item.id)));
if (!languages.length) throw new Error('Choose at least one supported voice language.');
const queue = [...new Set(/** @type {string[]} */ (languages.map((item) => item.model)))];

async function render() {
  for (let code; (code = queue.shift());) {
    try {
      const { bytes } = await getWeights(code, new AbortController().signal, undefined, 95000);
      const engine = await ninada({ model: bytes, lang: code, ort, providers: ['wasm'] });
      try {
        if (!engine.isNeural) throw new Error('Neural model failed to initialize.');
        for (const { id } of languages.filter((item) => item.model === code)) {
          const path = new URL(`../public/audio/prompts/v1/${id}/`, import.meta.url);
          await mkdir(path, { recursive: true });
          for (const field of fields) {
            const text =
              field === 'retry'
                ? retryReply(id)
                : field === 'confirm'
                  ? confirmationCue(id)
                  : readRequest(emptyPlan, [/** @type {MissingField} */ (field)], id);
            const wav = await engine.speak(normalizeVoiceText(text, id), {
              lang: code,
              tier: 'neural',
              noise: 0,
              maxClauseChars: 200,
            });
            await writeFile(new URL(field + '.wav', path), new Uint8Array(wav));
          }
          console.log(`Saved ${fields.length} Ninada prompts for ${id}`);
        }
      } finally {
        await engine.dispose();
      }
    } catch (error) {
      console.error(`Could not generate ${code}: ${/** @type {Error} */ (error).message}`);
      process.exitCode = 1;
    }
  }
}

await Promise.all([render(), render(), render()]);
