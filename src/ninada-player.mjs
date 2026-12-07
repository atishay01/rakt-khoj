
import { encodeWavBuffer } from 'ninada';

const promptCache = 'rakt-khoj-prompt-audio-v3';

export function createVoicePlayer() {
  let worker;
  let context;
  let prepared;
  let playback;
  let lastReply;
  let serial = 0;

  function unlock() {
    const Audio = window.AudioContext || window.webkitAudioContext;
    if (!Audio) return;
    try {
      context ??= new Audio({ latencyHint: 'playback' });
      if (context.state === 'suspended') context.resume().catch(() => {});
    } catch {}
  }

  function clearMedia(job) {
    const media = job.media;
    if (!media) return;
    job.media = null;
    media.audio.pause();
    media.audio.removeAttribute('src');
    media.audio.load();
    URL.revokeObjectURL(media.url);
  }

  async function playBuffer(job, buffer) {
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
    if (context.state !== 'running') throw new Error('Browser audio is paused.');
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.connect(context.destination);
    job.source = source;
    source.onended = () => { job.source = null; source.disconnect(); };
    source.start();
  }

  function getWorker() {
    if (worker) return worker;
    worker = new Worker(new URL('./voice-worker.mjs', import.meta.url), { type: 'module' });
    worker.onerror = () => {
      const error = new Error('The speech engine stopped.');
      prepared?.reject(error);
      playback?.reject(error);
      prepared = null;
      worker?.terminate();
      worker = null;
    };
    worker.onmessage = ({ data }) => {
      if (data.id === prepared?.id) {
        if (data.type === 'progress') prepared.progress(data.progress);
        if (data.type === 'ready') prepared.resolve({ cached: data.cached });
        if (data.type === 'error') {
          prepared.reject(new Error(data.error));
          prepared = null;
        }
      }
      const job = playback;
      if (data.id !== job?.id) return;
      if (data.type === 'audio') job.resolve(data.wav);
      if (data.type === 'error') job.reject(new Error(data.error));
    };
    return worker;
  }

  function warm(language, progress = () => {}) {
    if (prepared?.language === language) return prepared.promise;
    prepared?.reject(new Error('Voice changed.'));
    const active = { id: ++serial, language, progress };
    active.promise = new Promise((resolve, reject) => Object.assign(active, { resolve, reject }));
    prepared = active;
    try { getWorker().postMessage({ type: 'warm', id: active.id, language }); }
    catch (error) { prepared = null; active.reject(error); }
    return active.promise;
  }

  function stop() {
    const job = playback;
    playback = null;
    if (job) {
      job.controller.abort();
      job.resolve();
      worker?.postMessage({ type: 'stop', id: job.id });
      clearMedia(job);
      if (job.source) {
        try { job.source.stop(); } catch {}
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

  async function savedClip(url, cache, signal) {
    if (!url) return null;
    try {
      const hit = await cache?.match(url).catch(() => null);
      if (hit) {
        try { return await context.decodeAudioData(await hit.arrayBuffer()); }
        catch { await cache.delete(url).catch(() => {}); }
      }
      const response = await fetch(url, { signal });
      if (!response.ok || !response.headers.get('content-type')?.startsWith('audio/')) return null;
      const copy = cache ? response.clone() : null;
      const buffer = await context.decodeAudioData(await response.arrayBuffer());
      if (copy) cache.put(url, copy).catch(() => {});
      return buffer;
    } catch { return null; }
  }

  async function speak(text, language, field, { cue, replay = false } = {}) {
    const key = JSON.stringify([language, field ?? null, text]);
    if (playback?.key === key && (playback.pending || (!replay && (playback.media || playback.source)))) return;
    stop();
    const job = { id: ++serial, key, pending: true, controller: new AbortController() };
    const done = new Promise((resolve, reject) => Object.assign(job, { resolve, reject }));
    done.catch(() => {});
    playback = job;
    try {
      if (!context) throw new Error('Web Audio is unavailable.');
      if (lastReply?.key === key) {
        await playBuffer(job, lastReply.buffer);
        return;
      }
      const url = field && `/audio/prompts/v1/${language}/${field}.wav`;
      const cache = url ? await window.caches?.open(promptCache).catch(() => null) : null;
      if (playback !== job) return;
      const clip = await savedClip(url, cache, job.controller.signal);
      if (playback !== job) return;
      if (clip) {
        await playBuffer(job, clip);
        if (playback === job) lastReply = { key, buffer: clip };
        return;
      }
      const cueURL = cue && text.endsWith(cue) && `/audio/prompts/v1/${language}/confirm.wav`;
      const cueStore = cueURL && window.caches?.open(promptCache).catch(() => null);
      const [ending] = await Promise.all([
        cueURL ? Promise.resolve(cueStore).then(store => savedClip(cueURL, store, job.controller.signal)) : null,
        warm(language),
      ]);
      if (playback !== job) return;
      const details = ending ? text.slice(0, -cue.length).trimEnd() : text;
      getWorker().postMessage({ type: 'speak', id: job.id, text: details, language });
      const wav = await done;
      if (playback !== job) return;
      const copy = cache && new Response(wav, { headers: { 'Content-Type': 'audio/wav' } });
      let buffer = await context.decodeAudioData(wav);
      if (playback !== job) return;
      if (ending) {
        // Both decodes use the AudioContext rate. Join them before starting a single source.
        const review = context.createBuffer(1, buffer.length + ending.length, context.sampleRate);
        review.copyToChannel(buffer.getChannelData(0), 0);
        review.copyToChannel(ending.getChannelData(0), 0, buffer.length);
        buffer = review;
      }
      await playBuffer(job, buffer);
      if (playback !== job) return;
      lastReply = { key, buffer };
      if (copy) cache.put(url, copy).catch(() => {});
    } catch (error) {
      if (playback === job) { stop(); throw error; }
    } finally {
      job.pending = false;
    }
  }

  return { warm, unlock, speak, stop, release };
}
