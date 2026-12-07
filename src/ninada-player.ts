import { encodeWavBuffer } from 'ninada';
import type { VoiceProgress } from './types.ts';
import type { WorkerReply, WorkerRequest } from './voice-worker.ts';

const promptCache = 'rakt-khoj-prompt-audio-v3';

interface Deferred<T> {
  resolve: (value: T) => void;
  reject: (error: Error) => void;
}

interface Preparation extends Deferred<{ cached: boolean }> {
  id: number;
  language: string;
  progress: (progress: VoiceProgress) => void;
  promise: Promise<{ cached: boolean }>;
}

interface Playback extends Deferred<ArrayBuffer | undefined> {
  id: number;
  key: string;
  pending: boolean;
  controller: AbortController;
  media?: { audio: HTMLAudioElement; url: string } | null;
  source?: AudioBufferSourceNode | null;
}

export interface SpeakOptions {
  // The spoken ending of a review, played from a recorded clip when one exists.
  cue?: string;
  // Play again even if this reply is already playing.
  replay?: boolean;
}

export type VoicePlayer = ReturnType<typeof createVoicePlayer>;

type AudioContextClass = typeof AudioContext;

export function createVoicePlayer() {
  let worker: Worker | null = null;
  let context: AudioContext | undefined;
  let prepared: Preparation | null = null;
  let playback: Playback | null = null;
  let lastReply: { key: string; buffer: AudioBuffer } | undefined;
  let serial = 0;

  function unlock() {
    const Audio = window.AudioContext || (window as { webkitAudioContext?: AudioContextClass }).webkitAudioContext;
    if (!Audio) return;
    try {
      context ??= new Audio({ latencyHint: 'playback' });
      if (context.state === 'suspended') context.resume().catch(() => {});
    } catch {
      // Some browsers refuse an audio context until the visitor interacts; the next tap tries again.
    }
  }

  function clearMedia(job: Playback) {
    const media = job.media;
    if (!media) return;
    job.media = null;
    media.audio.pause();
    media.audio.removeAttribute('src');
    media.audio.load();
    URL.revokeObjectURL(media.url);
  }

  async function playBuffer(job: Playback, buffer: AudioBuffer) {
    if (job !== playback) return;
    // Give the browser's media player the complete WAV so it owns the output clock.
    const wav = encodeWavBuffer(buffer.getChannelData(0), buffer.sampleRate);
    const url = URL.createObjectURL(new Blob([wav], { type: 'audio/wav' }));
    const audio = new Audio();
    job.media = { audio, url };
    audio.addEventListener('ended', () => clearMedia(job), { once: true });
    audio.src = url;
    try {
      await audio.play();
      return;
    } catch {
      clearMedia(job);
    }
    if (job !== playback) return;
    if (context?.state !== 'running') throw new Error('Browser audio is paused.');
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    job.source = source;
    source.onended = () => {
      job.source = null;
      source.disconnect();
    };
    source.start();
  }

  function getWorker() {
    if (worker) return worker;
    const created = new Worker(new URL('./voice-worker.ts', import.meta.url), { type: 'module' });
    worker = created;
    created.onerror = () => {
      const error = new Error('The speech engine stopped.');
      prepared?.reject(error);
      playback?.reject(error);
      prepared = null;
      worker?.terminate();
      worker = null;
    };
    created.onmessage = ({ data }: MessageEvent<WorkerReply>) => {
      if (prepared && data.id === prepared.id) {
        if (data.type === 'progress') prepared.progress(data.progress);
        if (data.type === 'ready') prepared.resolve({ cached: data.cached });
        if (data.type === 'error') {
          prepared.reject(new Error(data.error));
          prepared = null;
        }
      }
      const job = playback;
      if (!job || data.id !== job.id) return;
      if (data.type === 'audio') job.resolve(data.wav);
      if (data.type === 'error') job.reject(new Error(data.error));
    };
    return created;
  }

  const send = (message: WorkerRequest, target = getWorker()) => target.postMessage(message);

  function warm(language: string, progress: (progress: VoiceProgress) => void = () => {}) {
    if (prepared?.language === language) return prepared.promise;
    prepared?.reject(new Error('Voice changed.'));
    const active = { id: ++serial, language, progress } as Preparation;
    active.promise = new Promise((resolve, reject) => Object.assign(active, { resolve, reject }));
    prepared = active;
    try {
      send({ type: 'warm', id: active.id, language });
    } catch (error) {
      prepared = null;
      active.reject(error as Error);
    }
    return active.promise;
  }

  function stop() {
    const job = playback;
    playback = null;
    if (job) {
      job.controller.abort();
      job.resolve(undefined);
      if (worker) send({ type: 'stop', id: job.id }, worker);
      clearMedia(job);
      if (job.source) {
        try {
          job.source.stop();
        } catch {
          // The clip had already finished.
        }
        job.source.disconnect();
      }
    }
    window.speechSynthesis?.cancel();
  }

  // Stops any voice download and frees the speech engine, for low-data mode.
  function release() {
    stop();
    prepared?.reject(new Error('Voice turned off.'));
    prepared = null;
    worker?.terminate();
    worker = null;
  }

  async function savedClip(
    audio: AudioContext,
    url: string | false | undefined,
    cache: Cache | null | undefined,
    signal: AbortSignal,
  ) {
    if (!url) return null;
    try {
      const hit = await cache?.match(url).catch(() => null);
      if (hit) {
        try {
          return await audio.decodeAudioData(await hit.arrayBuffer());
        } catch {
          await cache?.delete(url).catch(() => {});
        }
      }
      const response = await fetch(url, { signal });
      if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/')) return null;
      const copy = cache ? response.clone() : null;
      const buffer = await audio.decodeAudioData(await response.arrayBuffer());
      if (copy) cache?.put(url, copy).catch(() => {});
      return buffer;
    } catch {
      return null;
    }
  }

  async function speak(text: string, language: string, field?: string, { cue, replay = false }: SpeakOptions = {}) {
    const key = JSON.stringify([language, field ?? null, text]);
    if (playback?.key === key && (playback.pending || (!replay && (playback.media || playback.source)))) return;
    stop();
    const job = { id: ++serial, key, pending: true, controller: new AbortController() } as Playback;
    const done = new Promise<ArrayBuffer | undefined>((resolve, reject) => Object.assign(job, { resolve, reject }));
    done.catch(() => {});
    playback = job;
    try {
      const audio = context;
      if (!audio) throw new Error('Web Audio is unavailable.');
      if (lastReply?.key === key) {
        await playBuffer(job, lastReply.buffer);
        return;
      }
      const url = field && `/audio/prompts/v1/${language}/${field}.wav`;
      const cache = url ? await window.caches?.open(promptCache).catch(() => null) : null;
      if (playback !== job) return;
      const clip = await savedClip(audio, url, cache, job.controller.signal);
      if (playback !== job) return;
      if (clip) {
        await playBuffer(job, clip);
        if (playback === job) lastReply = { key, buffer: clip };
        return;
      }
      const cueURL = cue && text.endsWith(cue) && `/audio/prompts/v1/${language}/confirm.wav`;
      const cueStore = cueURL ? window.caches?.open(promptCache).catch(() => null) : undefined;
      const [ending] = await Promise.all([
        cueURL
          ? Promise.resolve(cueStore).then((store) => savedClip(audio, cueURL, store, job.controller.signal))
          : null,
        warm(language),
      ]);
      if (playback !== job) return;
      const details = ending && cue ? text.slice(0, -cue.length).trimEnd() : text;
      send({ type: 'speak', id: job.id, text: details, language });
      const wav = await done;
      // stop() settles the job without audio.
      if (playback !== job || !wav) return;
      const copy = cache && new Response(wav, { headers: { 'Content-Type': 'audio/wav' } });
      let buffer = await audio.decodeAudioData(wav);
      if (playback !== job) return;
      if (ending) {
        // Both decodes use the AudioContext rate. Join them before starting a single source.
        const review = audio.createBuffer(1, buffer.length + ending.length, audio.sampleRate);
        review.copyToChannel(buffer.getChannelData(0), 0);
        review.copyToChannel(ending.getChannelData(0), 0, buffer.length);
        buffer = review;
      }
      await playBuffer(job, buffer);
      if (playback !== job) return;
      lastReply = { key, buffer };
      if (copy && url) cache.put(url, copy).catch(() => {});
    } catch (error) {
      if (playback === job) {
        stop();
        throw error;
      }
    } finally {
      job.pending = false;
    }
  }

  return { warm, unlock, speak, stop, release };
}
