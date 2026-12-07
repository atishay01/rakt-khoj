import { languageById } from './voice-languages.mjs';
import { loadVoice, type LoadedVoice } from './voice-engine.mjs';
import type { VoiceProgress } from './types.ts';

// The page sends these to the worker.
export type WorkerRequest =
  | { type: 'warm'; id: number; language: string }
  | { type: 'speak'; id: number; text: string; language: string }
  | { type: 'stop'; id: number };

// The worker sends these back.
export type WorkerReply =
  | { type: 'progress'; id: number; progress: VoiceProgress }
  | { type: 'ready'; id: number; cached: boolean }
  | { type: 'audio'; id: number; wav: ArrayBuffer }
  | { type: 'error'; id: number; error: string };

// The DOM library types `self` as a window, so describe the worker scope this file uses.
const scope = self as unknown as {
  postMessage(message: WorkerReply, transfer?: Transferable[]): void;
  onmessage: ((event: MessageEvent<WorkerRequest>) => void) | null;
};

interface Entry {
  code: string | null;
  controller: AbortController;
  id: number;
  promise: Promise<LoadedVoice>;
}

const failed = (error: unknown) => (error instanceof Error ? error.message : String(error));

let active: Entry | null = null;
let current: { id: number; controller: AbortController } | null = null;
let queue: Promise<unknown> = Promise.resolve();

function warm({ id, language }: { id: number; language: string }) {
  const code = languageById[language].model;
  if (active?.code !== code) {
    const previous = active;
    previous?.controller.abort();
    current?.controller.abort();
    if (previous) {
      Promise.allSettled([previous.promise, queue])
        .then(([old]) => {
          if (old.status === 'fulfilled') return old.value.engine.dispose();
        })
        .catch(() => {});
    }
    const controller = new AbortController();
    const entry: Entry = {
      code,
      controller,
      id,
      promise: loadVoice(language, controller.signal, (progress) => {
        scope.postMessage({ type: 'progress', id: entry.id, progress });
      }).catch((error: unknown) => {
        if (active === entry) active = null;
        throw error;
      }),
    };
    active = entry;
  }
  const entry = active!;
  entry.id = id;
  entry.promise
    .then(({ cached }) => scope.postMessage({ type: 'ready', id, cached }))
    .catch((error: unknown) => scope.postMessage({ type: 'error', id, error: failed(error) }));
}

function play({ id, text, language }: { id: number; text: string; language: string }) {
  current?.controller.abort();
  const job = { id, controller: new AbortController() };
  current = job;
  const { signal } = job.controller;
  const entry = active;
  queue = queue
    .catch(() => {})
    .then(async () => {
      if (!entry) throw new Error('The voice is not ready.');
      const { engine } = await entry.promise;
      signal.throwIfAborted();
      const code = languageById[language].model ?? undefined;
      // Produce the whole reply before playing it so slow inference cannot interrupt speech.
      const wav = await engine.speak(text, { lang: code, tier: 'neural', signal, maxClauseChars: 220 });
      signal.throwIfAborted();
      scope.postMessage({ type: 'audio', id, wav }, [wav]);
    })
    .catch((error: unknown) => {
      if (!signal.aborted) scope.postMessage({ type: 'error', id, error: failed(error) });
    });
}

scope.onmessage = ({ data }) => {
  if (data.type === 'warm') warm(data);
  if (data.type === 'speak') play(data);
  if (data.type === 'stop' && data.id === current?.id) current.controller.abort();
};
