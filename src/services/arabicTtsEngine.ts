// In-app local Arabic neural TTS engine using @huggingface/transformers + Xenova/mms-tts-ara (q8 ONNX, ~36.6 MB).
// Model license: CC-BY-NC-4.0 (Meta MMS). Runs 100% locally in WebAssembly inside a dedicated Web Worker
// (with safe main-thread fallback if module Workers are unavailable).
// Weights are downloaded once from Hugging Face and cached persistently in Cache Storage for offline reuse.
// User conversation text is NEVER sent to any external server or speech provider.

export const ARABIC_TTS_MODEL_ID = 'Xenova/mms-tts-ara';
const TRANSFORMERS_CACHE_NAME = 'transformers-cache';
const MIN_VALID_MODEL_BYTES = 1_000_000;

export type EngineStage =
  | 'idle'
  | 'downloading'
  | 'preparing'
  | 'initializing'
  | 'ready'
  | 'failed';

export type ModelSource = 'unknown' | 'memory' | 'cache' | 'network';

export interface TtsEngineSnapshot {
  stage: EngineStage;
  progress: number | null; // 0..99 only while actively downloading bytes; null = indeterminate
  source: ModelSource;
}

interface SynthOutput {
  audio: Float32Array;
  sampling_rate: number;
}

type WorkerOutbound =
  | { type: 'stage'; stage: 'downloading' | 'preparing'; progress?: number; source: 'cache' | 'network' }
  | { type: 'ready'; id: number; source: 'cache' | 'network'; downloadMs: number; initMs: number }
  | { type: 'audio'; id: number; audio: Float32Array; samplingRate: number; synthMs: number }
  | { type: 'error'; id: number; message: string };

// Tiny valid 1-sample silent WAV data URI used synchronously inside user taps to unlock iOS Safari audio
const SILENT_WAV_DATA_URI =
  'data:audio/wav;base64,UklGRiYAAABXQVZFZm10IBAAAAABAAEARKwAAIhYAQACABAAZGF0YQIAAAAAAA==';

// Lightweight dev-only performance logger (never logs user text, names, or sensitive data)
export function logVoicePerf(metric: string, data: Record<string, string | number | boolean>): void {
  if (import.meta.env?.DEV) {
    console.info(`[voice-perf] ${metric}`, data);
  }
}

let engineSnapshot: TtsEngineSnapshot = {
  stage: 'idle',
  progress: null,
  source: 'unknown',
};

const statusListeners = new Set<(snap: TtsEngineSnapshot) => void>();

function updateEngineSnapshot(next: Partial<TtsEngineSnapshot>): void {
  engineSnapshot = { ...engineSnapshot, ...next };
  statusListeners.forEach((cb) => {
    try {
      cb(engineSnapshot);
    } catch {
      // Ignore listener errors
    }
  });
}

export function getArabicTtsSnapshot(): TtsEngineSnapshot {
  return engineSnapshot;
}

export function subscribeArabicTtsStatus(cb: (snap: TtsEngineSnapshot) => void): () => void {
  statusListeners.add(cb);
  cb(engineSnapshot);
  return () => {
    statusListeners.delete(cb);
  };
}

let worker: Worker | null = null;
let workerUnavailable = false;
let workerSeq = 1;
const pendingWorkerRequests = new Map<
  number,
  { resolve: (val: WorkerOutbound) => void; reject: (err: Error) => void }
>();

let initPromise: Promise<void> | null = null;
let engineReady = false;
let mainThreadSynth: ((text: string) => Promise<SynthOutput>) | null = null;

let sharedAudio: HTMLAudioElement | null = null;
let activeObjectUrl: string | null = null;
let audioUnlocked = false;

// In-memory LRU cache of synthesized WAV blobs for instant 0ms Repeat playback
const MAX_CACHE_ENTRIES = 32;
const wavCache = new Map<string, Blob>();

function setCachedWav(key: string, blob: Blob): void {
  if (wavCache.has(key)) {
    wavCache.delete(key);
  }
  wavCache.set(key, blob);
  if (wavCache.size > MAX_CACHE_ENTRIES) {
    const oldestKey = wavCache.keys().next().value;
    if (oldestKey) wavCache.delete(oldestKey);
  }
}

export function isArabicTtsReady(): boolean {
  return engineReady;
}

export function isWebAssemblySupported(): boolean {
  return typeof WebAssembly === 'object' && typeof WebAssembly.instantiate === 'function';
}

// Silently warm the Web Worker in the background ONLY if the model is already cached locally.
// Triggers zero network bytes when uncached, making repeat launches near-instant.
export async function preloadArabicTtsIfCached(): Promise<void> {
  if (engineReady || initPromise || !isWebAssemblySupported()) return;
  const source = await checkMainThreadModelCache();
  if (source !== 'cache') return;
  try {
    await loadArabicTtsEngine();
  } catch {
    // Non-fatal background warmup
  }
}

export function getSharedAudioElement(): HTMLAudioElement {
  if (!sharedAudio) {
    const el = new Audio();
    el.preload = 'auto';
    el.setAttribute('playsinline', '');
    el.setAttribute('webkit-playsinline', '');
    sharedAudio = el;
  }
  return sharedAudio;
}

// Call synchronously inside a user tap/submit handler so iPhone Safari and Android Chrome permit playback after async synthesis
export function unlockSharedAudio(): void {
  if (typeof window === 'undefined') return;
  try {
    const nav = navigator as unknown as { audioSession?: { type: string } };
    if (nav.audioSession && nav.audioSession.type !== 'playback') {
      nav.audioSession.type = 'playback';
    }
  } catch {
    // audioSession is optional (iOS 17+)
  }

  // Also warm up SpeechSynthesis inside the trusted user gesture for English mode & Arabic fallback
  try {
    if ('speechSynthesis' in window && typeof window.SpeechSynthesisUtterance !== 'undefined') {
      const synth = window.speechSynthesis;
      if (synth.paused) synth.resume();
      if (!synth.speaking && !synth.pending) {
        const primer = new window.SpeechSynthesisUtterance('');
        primer.volume = 0;
        synth.speak(primer);
      }
    }
  } catch {
    // Ignore optional SpeechSynthesis warm-up errors
  }

  const audio = getSharedAudioElement();
  if (audioUnlocked) {
    audio.muted = false;
    audio.volume = 1;
    return;
  }
  try {
    // Unlock with an audible-mode 1-sample silent WAV (muted=true fails to unlock unmuted playback on some iOS Safari versions)
    audio.muted = false;
    audio.volume = 0.01;
    audio.src = SILENT_WAV_DATA_URI;
    const p = audio.play();
    if (p && typeof p.then === 'function') {
      p.then(() => {
        if (audio.src === SILENT_WAV_DATA_URI) {
          audio.pause();
          audio.currentTime = 0;
        }
        audio.volume = 1;
        audio.muted = false;
        audioUnlocked = true;
      }).catch(() => {
        audio.volume = 1;
        audio.muted = false;
      });
    } else {
      audio.volume = 1;
      audio.muted = false;
    }
  } catch {
    audio.volume = 1;
    audio.muted = false;
  }
}

export function stopSharedAudio(): void {
  if (!sharedAudio) return;
  try {
    sharedAudio.onplaying = null;
    sharedAudio.onended = null;
    sharedAudio.onerror = null;
    if (!sharedAudio.paused) {
      sharedAudio.pause();
    }
    if (sharedAudio.currentTime !== 0) {
      sharedAudio.currentTime = 0;
    }
  } catch {
    // Ignore pause errors
  }
  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // Ignore revoke errors
    }
    activeObjectUrl = null;
  }
}

// Fully release audio element resources when the user ends the active voice session or signs out
export function releaseSharedAudio(): void {
  stopSharedAudio();
  audioUnlocked = false;
  if (!sharedAudio) return;
  try {
    sharedAudio.removeAttribute('src');
    sharedAudio.load();
  } catch {
    // Ignore release errors
  }
}

// Convert integer 0..99 into natural Arabic words for MMS-TTS (which has no digit tokens in vocab.json)
function numberToArabicWords(num: number): string {
  const ones = [
    'صفر',
    'واحد',
    'اثنان',
    'ثلاثة',
    'أربعة',
    'خمسة',
    'ستة',
    'سبعة',
    'ثمانية',
    'تسعة',
    'عشرة',
    'أحد عشر',
    'اثنا عشر',
    'ثلاثة عشر',
    'أربعة عشر',
    'خمسة عشر',
    'ستة عشر',
    'سبعة عشر',
    'ثمانية عشر',
    'تسعة عشر',
  ];
  const tens = ['', '', 'عشرون', 'ثلاثون', 'أربعون', 'خمسون', 'ستون', 'سبعون', 'ثمانون', 'تسعون'];

  if (num < 20) return ones[num] || String(num);
  if (num < 100) {
    const t = Math.floor(num / 10);
    const o = num % 10;
    return o === 0 ? tens[t] : `${ones[o]} و${tens[t]}`;
  }
  return '';
}

const KNOWN_LATIN_TO_ARABIC: Record<string, string> = {
  daman: 'دامان',
  tullab: 'طلاب',
  pro: 'برو',
  pdf: 'بي دي إف',
  svu: 'الجامعة الافتراضية السورية',
  qr: 'كيو آر',
  ai: 'الذكاء الاصطناعي',
  faq: 'الأسئلة الشائعة',
  ahmad: 'أحمد',
  ahmed: 'أحمد',
  mohammad: 'محمد',
  mohammed: 'محمد',
  muhammad: 'محمد',
  sara: 'سارة',
  sarah: 'سارة',
  omar: 'عمر',
  ali: 'علي',
  youssef: 'يوسف',
  yousef: 'يوسف',
  khaled: 'خالد',
  khalid: 'خالد',
  nour: 'نور',
  maya: 'مايا',
  rami: 'رامي',
  lina: 'لينا',
  zeina: 'زينة',
  jad: 'جاد',
  karim: 'كريم',
  tarek: 'طارق',
  tariq: 'طارق',
};

function transliterateLatinWord(word: string): string {
  const lower = word.toLowerCase();
  if (KNOWN_LATIN_TO_ARABIC[lower]) {
    return KNOWN_LATIN_TO_ARABIC[lower];
  }
  const out = lower
    .replace(/sh/g, 'ش')
    .replace(/ch/g, 'تش')
    .replace(/th/g, 'ث')
    .replace(/dh/g, 'ذ')
    .replace(/kh/g, 'خ')
    .replace(/gh/g, 'غ')
    .replace(/ph/g, 'ف')
    .replace(/oo/g, 'و')
    .replace(/ee/g, 'ي')
    .replace(/ou/g, 'و')
    .replace(/ai/g, 'اي');

  const map: Record<string, string> = {
    a: 'ا',
    b: 'ب',
    c: 'ك',
    d: 'د',
    e: 'ي',
    f: 'ف',
    g: 'غ',
    h: 'ه',
    i: 'ي',
    j: 'ج',
    k: 'ك',
    l: 'ل',
    m: 'م',
    n: 'ن',
    o: 'و',
    p: 'ب',
    q: 'ق',
    r: 'ر',
    s: 'س',
    t: 'ت',
    u: 'و',
    v: 'ف',
    w: 'و',
    x: 'كس',
    y: 'ي',
    z: 'ز',
  };

  let result = '';
  for (const ch of out) {
    result += map[ch] ?? ch;
  }
  return result;
}

// Convert Arabic display text into clean tokens supported by Xenova/mms-tts-ara vocab.json
export function prepareArabicTtsText(raw: string): string {
  return raw
    .replace(/tullab\s+pro/gi, 'طلاب برو')
    .replace(/[•·—–|]/g, ' ')
    .replace(/[\u064B-\u065F\u0670\u0640]/g, '')
    .replace(/[٠-٩]/g, (d) => String('٠١٢٣٤٥٦٧٨٩'.indexOf(d)))
    .replace(/\b\d{1,2}\b/g, (m) => numberToArabicWords(Number(m)))
    .replace(/[A-Za-z]+/g, (w) => transliterateLatinWord(w))
    .replace(/[^\u0621-\u063A\u0641-\u064A\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function splitLongPhraseByWords(phrase: string, maxChars: number): string[] {
  if (phrase.length <= maxChars) return [phrase];
  const words = phrase.split(' ').filter(Boolean);
  const out: string[] = [];
  let buf = '';
  for (const w of words) {
    if (!buf) {
      buf = w;
    } else if (buf.length + 1 + w.length <= maxChars) {
      buf = `${buf} ${w}`;
    } else {
      out.push(buf);
      buf = w;
    }
  }
  if (buf) out.push(buf);
  return out;
}

// Fast-start smooth chunking: keeps the FIRST chunk concise (~52 chars on punctuation/words)
// for quick start while grouping following sentences (~110 chars) for smooth, connected speech.
export function splitArabicSpeechChunks(
  raw: string,
  maxChars = 110,
  firstChunkMax = 52
): string[] {
  const cleanRaw = raw.trim();
  if (!cleanRaw) return [];

  const rawParts = cleanRaw
    .split(/(?<=[.!?؟!؛،:\n])\s+/)
    .map((p) => prepareArabicTtsText(p))
    .filter(Boolean);

  if (rawParts.length === 0) {
    const whole = prepareArabicTtsText(cleanRaw);
    return whole ? splitLongPhraseByWords(whole, maxChars) : [];
  }

  const normalized: string[] = [];
  for (let i = 0; i < rawParts.length; i++) {
    const limit = i === 0 ? firstChunkMax : maxChars;
    const pieces = splitLongPhraseByWords(rawParts[i], limit);
    normalized.push(...pieces);
  }

  const merged: string[] = [];
  let buf = '';
  for (let i = 0; i < normalized.length; i++) {
    const part = normalized[i];
    const limit = merged.length === 0 ? firstChunkMax : maxChars;
    if (!buf) {
      buf = part;
    } else if (buf.length + 1 + part.length <= limit) {
      buf = `${buf} ${part}`;
    } else {
      merged.push(buf);
      buf = part;
    }
  }
  if (buf) merged.push(buf);
  return merged;
}

// Trim excessive leading/trailing dead silence from TTS PCM chunks while preserving ~60ms
// natural breath padding so words are never clipped and sentence transitions flow smoothly.
export function trimSilencePcm(
  samples: Float32Array,
  samplingRate: number,
  threshold = 0.008,
  padMs = 60
): Float32Array {
  if (samples.length === 0) return samples;
  let start = 0;
  let end = samples.length - 1;
  while (start < end && Math.abs(samples[start]) < threshold) start++;
  while (end > start && Math.abs(samples[end]) < threshold) end--;
  if (start >= end) return samples;

  const padSamples = Math.round((samplingRate * padMs) / 1000);
  const sliceStart = Math.max(0, start - padSamples);
  const sliceEnd = Math.min(samples.length, end + padSamples + 1);
  return samples.subarray(sliceStart, sliceEnd);
}

export function encodePcmToWavBlob(samples: Float32Array, samplingRate: number): Blob {
  const numChannels = 1;
  const bitsPerSample = 16;
  const bytesPerSample = bitsPerSample / 8;
  const dataLength = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataLength);
  const view = new DataView(buffer);

  const writeString = (offset: number, str: string) => {
    for (let i = 0; i < str.length; i++) {
      view.setUint8(offset + i, str.charCodeAt(i));
    }
  };

  writeString(0, 'RIFF');
  view.setUint32(4, 36 + dataLength, true);
  writeString(8, 'WAVE');
  writeString(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, numChannels, true);
  view.setUint32(24, samplingRate, true);
  view.setUint32(28, samplingRate * numChannels * bytesPerSample, true);
  view.setUint16(32, numChannels * bytesPerSample, true);
  view.setUint16(34, bitsPerSample, true);
  writeString(36, 'data');
  view.setUint32(40, dataLength, true);

  let offset = 44;
  for (let i = 0; i < samples.length; i++) {
    const s = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(offset, s < 0 ? s * 0x8000 : s * 0x7fff, true);
    offset += 2;
  }

  return new Blob([buffer], { type: 'audio/wav' });
}

function getOrCreateWorker(): Worker | null {
  if (workerUnavailable || typeof Worker === 'undefined') return null;
  if (worker) return worker;

  try {
    const w = new Worker(new URL('../workers/arabicTtsWorker.ts', import.meta.url), {
      type: 'module',
    });

    w.addEventListener('message', (event: MessageEvent<WorkerOutbound>) => {
      const msg = event.data;
      if (!msg) return;

      if (msg.type === 'stage') {
        updateEngineSnapshot({
          stage: msg.stage,
          progress: msg.stage === 'downloading' && typeof msg.progress === 'number' ? msg.progress : null,
          source: msg.source,
        });
        return;
      }

      const pending = pendingWorkerRequests.get(msg.id);
      if (!pending) return;
      pendingWorkerRequests.delete(msg.id);

      if (msg.type === 'error') {
        pending.reject(new Error(msg.message));
      } else {
        pending.resolve(msg);
      }
    });

    w.addEventListener('error', () => {
      workerUnavailable = true;
      worker = null;
      pendingWorkerRequests.forEach((p) => p.reject(new Error('WORKER_CRASHED')));
      pendingWorkerRequests.clear();
    });

    worker = w;
    return w;
  } catch {
    workerUnavailable = true;
    return null;
  }
}

function sendWorkerRequest(
  w: Worker,
  payload: { type: 'init' } | { type: 'synthesize'; text: string }
): Promise<WorkerOutbound> {
  const id = workerSeq++;
  return new Promise((resolve, reject) => {
    pendingWorkerRequests.set(id, { resolve, reject });
    w.postMessage({ ...payload, id });
  });
}

async function checkMainThreadModelCache(): Promise<'cache' | 'network'> {
  if (typeof caches === 'undefined') return 'network';
  try {
    const cache = await caches.open(TRANSFORMERS_CACHE_NAME);
    const keys = await cache.keys();
    const modelReq = keys.find(
      (req) => req.url.includes('mms-tts-ara') && req.url.includes('model_quantized.onnx')
    );
    if (!modelReq) return 'network';
    const match = await cache.match(modelReq);
    if (!match || !match.ok) {
      await cache.delete(modelReq);
      return 'network';
    }
    const len = Number(match.headers.get('content-length') || '0');
    if (len > 0 && len < MIN_VALID_MODEL_BYTES) {
      await cache.delete(modelReq);
      return 'network';
    }
    return 'cache';
  } catch {
    return 'network';
  }
}

async function loadOnMainThreadFallback(): Promise<void> {
  const tStart = performance.now();
  const source = await checkMainThreadModelCache();
  updateEngineSnapshot({
    stage: source === 'cache' ? 'preparing' : 'downloading',
    progress: source === 'cache' ? null : 0,
    source,
  });

  const { env, pipeline } = await import('@huggingface/transformers');
  env.allowLocalModels = false;
  env.allowRemoteModels = true;
  env.useBrowserCache = true;
  if (env.backends?.onnx?.wasm) {
    env.backends.onnx.wasm.numThreads = 1;
    env.backends.onnx.wasm.proxy = false;
  }

  const fileProgress = new Map<string, { loaded: number; total: number }>();
  let downloadDoneAt = 0;

  const rawPipeline = await pipeline('text-to-speech', ARABIC_TTS_MODEL_ID, {
    dtype: 'q8',
    progress_callback: (ev: unknown) => {
      const info = (ev || {}) as {
        status?: string;
        progress?: number;
        loaded?: number;
        total?: number;
        file?: string;
      };
      if (source === 'cache') {
        updateEngineSnapshot({ stage: 'preparing', progress: null, source: 'cache' });
        return;
      }
      if (info.file && typeof info.total === 'number' && info.total > 0) {
        fileProgress.set(info.file, {
          loaded: typeof info.loaded === 'number' ? info.loaded : 0,
          total: info.total,
        });
        let loadedSum = 0;
        let totalSum = 0;
        fileProgress.forEach((v) => {
          loadedSum += v.loaded;
          totalSum += v.total;
        });
        if (totalSum > 0) {
          const pct = Math.round((loadedSum / totalSum) * 100);
          if (pct >= 100) {
            if (!downloadDoneAt) downloadDoneAt = performance.now();
            updateEngineSnapshot({ stage: 'preparing', progress: null, source: 'network' });
          } else {
            updateEngineSnapshot({
              stage: 'downloading',
              progress: Math.max(0, Math.min(99, pct)),
              source: 'network',
            });
          }
          return;
        }
      }
      if (info.status === 'done' && info.file?.includes('.onnx')) {
        if (!downloadDoneAt) downloadDoneAt = performance.now();
        updateEngineSnapshot({ stage: 'preparing', progress: null, source: 'network' });
      }
    },
  });

  mainThreadSynth = async (inputText: string) => {
    const result = (await (rawPipeline as unknown as (t: string) => Promise<SynthOutput>)(
      inputText
    )) as SynthOutput;
    if (!result || !result.audio || result.audio.length === 0) {
      throw new Error('EMPTY_AUDIO');
    }
    return result;
  };

  const tDone = performance.now();
  logVoicePerf('engine_init_main_thread', {
    source,
    downloadMs: source === 'network' && downloadDoneAt ? Math.round(downloadDoneAt - tStart) : 0,
    initMs: Math.round(downloadDoneAt ? tDone - downloadDoneAt : tDone - tStart),
  });
}

export async function loadArabicTtsEngine(): Promise<void> {
  if (engineReady) {
    updateEngineSnapshot({ stage: 'ready', progress: 100, source: 'memory' });
    return;
  }
  if (initPromise) return initPromise;

  if (!isWebAssemblySupported()) {
    updateEngineSnapshot({ stage: 'failed', progress: null });
    throw new Error('WASM_UNSUPPORTED');
  }

  initPromise = (async () => {
    try {
      const w = getOrCreateWorker();
      if (w) {
        try {
          const res = await sendWorkerRequest(w, { type: 'init' });
          if (res.type === 'ready') {
            engineReady = true;
            updateEngineSnapshot({ stage: 'ready', progress: 100, source: res.source });
            logVoicePerf('engine_init_worker', {
              source: res.source,
              downloadMs: res.downloadMs,
              initMs: res.initMs,
            });
            return;
          }
        } catch {
          // Worker init failed (e.g., restricted context/CSP) — cleanly fall back to main thread
          workerUnavailable = true;
          worker = null;
        }
      }

      await loadOnMainThreadFallback();
      engineReady = true;
      updateEngineSnapshot({ stage: 'ready', progress: 100 });
    } catch (err) {
      initPromise = null;
      updateEngineSnapshot({ stage: 'failed', progress: null });
      throw err;
    }
  })();

  return initPromise;
}

export async function synthesizeArabicChunkWav(preparedChunk: string): Promise<Blob> {
  const cached = wavCache.get(preparedChunk);
  if (cached) {
    wavCache.delete(preparedChunk);
    wavCache.set(preparedChunk, cached);
    logVoicePerf('chunk_cache_hit', { chars: preparedChunk.length });
    return cached;
  }

  await loadArabicTtsEngine();

  const w = getOrCreateWorker();
  if (w) {
    try {
      const res = await sendWorkerRequest(w, { type: 'synthesize', text: preparedChunk });
      if (res.type === 'audio') {
        const sr = res.samplingRate || 16000;
        const trimmed = trimSilencePcm(res.audio, sr);
        const wavBlob = encodePcmToWavBlob(trimmed, sr);
        setCachedWav(preparedChunk, wavBlob);
        logVoicePerf('chunk_synth_worker', {
          chars: preparedChunk.length,
          synthMs: res.synthMs,
          wavBytes: wavBlob.size,
        });
        return wavBlob;
      }
    } catch {
      // Fallback transparently if worker crashed during synthesis
      if (!mainThreadSynth) {
        await loadOnMainThreadFallback();
      }
    }
  }

  if (!mainThreadSynth) {
    await loadOnMainThreadFallback();
  }
  const t0 = performance.now();
  const out = await mainThreadSynth!(preparedChunk);
  const sr = out.sampling_rate || 16000;
  const trimmed = trimSilencePcm(out.audio, sr);
  const wavBlob = encodePcmToWavBlob(trimmed, sr);
  setCachedWav(preparedChunk, wavBlob);
  logVoicePerf('chunk_synth_main_thread', {
    chars: preparedChunk.length,
    synthMs: Math.round(performance.now() - t0),
    wavBytes: wavBlob.size,
  });
  return wavBlob;
}

export function playWavBlobOnSharedAudio(
  blob: Blob,
  handlers: {
    onPlaying?: () => void;
    onEnded?: () => void;
    onBlocked?: () => void;
    onError?: () => void;
  }
): void {
  const audio = getSharedAudioElement();
  // Cleanly release prior URL & handlers without forcing a redundant pause() when the prior chunk already ended
  audio.onplaying = null;
  audio.onended = null;
  audio.onerror = null;
  if (!audio.paused && !audio.ended) {
    try {
      audio.pause();
    } catch {
      // Ignore pause errors
    }
  }
  if (activeObjectUrl) {
    try {
      URL.revokeObjectURL(activeObjectUrl);
    } catch {
      // Ignore revoke errors
    }
    activeObjectUrl = null;
  }

  const url = URL.createObjectURL(blob);
  activeObjectUrl = url;
  let started = false;

  audio.src = url;
  audio.volume = 1;
  audio.muted = false;
  // Slightly crisp, natural medium speaking pace with pitch preservation
  try {
    const pitchAwareAudio = audio as HTMLAudioElement & {
      preservesPitch?: boolean;
      mozPreservesPitch?: boolean;
      webkitPreservesPitch?: boolean;
    };
    pitchAwareAudio.preservesPitch = true;
    pitchAwareAudio.mozPreservesPitch = true;
    pitchAwareAudio.webkitPreservesPitch = true;
    audio.defaultPlaybackRate = 1.06;
    audio.playbackRate = 1.06;
  } catch {
    // Ignore unsupported playbackRate/preservesPitch properties
  }

  audio.onplaying = () => {
    started = true;
    audioUnlocked = true;
    handlers.onPlaying?.();
  };

  audio.onended = () => {
    if (activeObjectUrl === url) {
      URL.revokeObjectURL(url);
      activeObjectUrl = null;
    }
    audio.onplaying = null;
    audio.onended = null;
    audio.onerror = null;
    handlers.onEnded?.();
  };

  audio.onerror = () => {
    if (activeObjectUrl === url) {
      URL.revokeObjectURL(url);
      activeObjectUrl = null;
    }
    audio.onplaying = null;
    audio.onended = null;
    audio.onerror = null;
    handlers.onError?.();
  };

  // Explicit load() helps iPhone Safari pick up newly assigned blob: WAV URLs reliably
  try {
    audio.load();
  } catch {
    // Ignore load errors
  }

  const playPromise = audio.play();
  if (playPromise && typeof playPromise.catch === 'function') {
    playPromise.catch((err: unknown) => {
      const name = (err as { name?: string })?.name || '';
      if (name === 'AbortError') return;
      if (name === 'NotAllowedError') {
        if (!started) {
          stopSharedAudio();
          handlers.onBlocked?.();
        }
        return;
      }
      stopSharedAudio();
      handlers.onError?.();
    });
  }
}
