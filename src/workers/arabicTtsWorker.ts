// Dedicated module Web Worker running @huggingface/transformers + Xenova/mms-tts-ara (q8 ONNX)
// off the main UI thread so React paint, scrolling, Stop button, and typing never freeze.
// Model license: CC-BY-NC-4.0 (Meta MMS). Runs 100% locally in WebAssembly; no text leaves the device.

import { env, pipeline } from '@huggingface/transformers';

const ARABIC_TTS_MODEL_ID = 'Xenova/mms-tts-ara';
const TRANSFORMERS_CACHE_NAME = 'transformers-cache';
const MIN_VALID_MODEL_BYTES = 1_000_000; // q8 model is ~36.6 MB; reject truncated/empty entries

interface SynthOutput {
  audio: Float32Array;
  sampling_rate: number;
}

type WorkerInbound =
  | { type: 'init'; id: number }
  | { type: 'synthesize'; id: number; text: string };

type WorkerOutbound =
  | { type: 'stage'; stage: 'downloading' | 'preparing'; progress?: number; source: 'cache' | 'network' }
  | { type: 'ready'; id: number; source: 'cache' | 'network'; downloadMs: number; initMs: number }
  | { type: 'audio'; id: number; audio: Float32Array; samplingRate: number; synthMs: number }
  | { type: 'error'; id: number; message: string };

let synthPromise: Promise<(text: string) => Promise<SynthOutput>> | null = null;
let loadedSynth: ((text: string) => Promise<SynthOutput>) | null = null;
let detectedSource: 'cache' | 'network' = 'network';
let lastDownloadMs = 0;
let lastInitMs = 0;

function post(msg: WorkerOutbound, transfer?: Transferable[]): void {
  if (transfer && transfer.length > 0) {
    (self as unknown as { postMessage: (m: WorkerOutbound, t: Transferable[]) => void }).postMessage(
      msg,
      transfer
    );
  } else {
    (self as unknown as { postMessage: (m: WorkerOutbound) => void }).postMessage(msg);
  }
}

// Verify whether the quantized ONNX model exists and looks non-empty inside Cache Storage.
// If an interrupted download left a corrupted/empty entry, remove it so the next load recovers cleanly.
async function checkModelCache(): Promise<'cache' | 'network'> {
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
    const contentLength = Number(match.headers.get('content-length') || '0');
    if (contentLength > 0 && contentLength < MIN_VALID_MODEL_BYTES) {
      await cache.delete(modelReq);
      return 'network';
    }
    if (contentLength === 0) {
      const buf = await match.clone().arrayBuffer();
      if (buf.byteLength < MIN_VALID_MODEL_BYTES) {
        await cache.delete(modelReq);
        return 'network';
      }
    }
    return 'cache';
  } catch {
    return 'network';
  }
}

async function ensureEngine(): Promise<(text: string) => Promise<SynthOutput>> {
  if (loadedSynth) return loadedSynth;
  if (synthPromise) return synthPromise;

  synthPromise = (async () => {
    try {
      const tStart = performance.now();
      detectedSource = await checkModelCache();

      env.allowLocalModels = false;
      env.allowRemoteModels = true;
      env.useBrowserCache = true;
      if (env.backends?.onnx?.wasm) {
        // Single-threaded WASM inside a dedicated Worker keeps the UI thread free
        // without requiring COOP/COEP headers (safe on iPhone Safari and iframes).
        env.backends.onnx.wasm.numThreads = 1;
        env.backends.onnx.wasm.proxy = false;
      }

      if (detectedSource === 'cache') {
        post({ type: 'stage', stage: 'preparing', source: 'cache' });
      } else {
        post({ type: 'stage', stage: 'downloading', progress: 0, source: 'network' });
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

          if (info.status === 'ready') {
            return;
          }

          if (detectedSource === 'cache') {
            // Cached load: report honest indeterminate preparing stage (never fake download progress)
            post({ type: 'stage', stage: 'preparing', source: 'cache' });
            return;
          }

          if (info.file && typeof info.total === 'number' && info.total > 0) {
            const loaded = typeof info.loaded === 'number' ? info.loaded : 0;
            fileProgress.set(info.file, { loaded, total: info.total });
            let loadedSum = 0;
            let totalSum = 0;
            fileProgress.forEach((v) => {
              loadedSum += v.loaded;
              totalSum += v.total;
            });
            if (totalSum > 0) {
              const rawPct = Math.round((loadedSum / totalSum) * 100);
              if (rawPct >= 100) {
                if (!downloadDoneAt) downloadDoneAt = performance.now();
                // Switch honestly from downloading -> indeterminate preparing (never stuck at 99%!)
                post({ type: 'stage', stage: 'preparing', source: 'network' });
              } else {
                post({
                  type: 'stage',
                  stage: 'downloading',
                  progress: Math.max(0, Math.min(99, rawPct)),
                  source: 'network',
                });
              }
              return;
            }
          }

          if (info.status === 'done' && info.file?.includes('.onnx')) {
            if (!downloadDoneAt) downloadDoneAt = performance.now();
            post({ type: 'stage', stage: 'preparing', source: 'network' });
          } else if (typeof info.progress === 'number' && info.progress < 100) {
            post({
              type: 'stage',
              stage: 'downloading',
              progress: Math.max(0, Math.min(99, Math.round(info.progress))),
              source: 'network',
            });
          } else if (info.progress === 100 || info.status === 'initiate') {
            if (downloadDoneAt) {
              post({ type: 'stage', stage: 'preparing', source: 'network' });
            }
          }
        },
      });

      const tDone = performance.now();
      lastDownloadMs =
        detectedSource === 'network' && downloadDoneAt > 0
          ? Math.round(downloadDoneAt - tStart)
          : 0;
      lastInitMs = Math.round(
        downloadDoneAt > 0 ? tDone - downloadDoneAt : tDone - tStart
      );

      loadedSynth = async (inputText: string) => {
        const result = (await (rawPipeline as unknown as (t: string) => Promise<SynthOutput>)(
          inputText
        )) as SynthOutput;
        if (!result || !result.audio || result.audio.length === 0) {
          throw new Error('EMPTY_AUDIO');
        }
        return result;
      };

      return loadedSynth;
    } catch (err) {
      synthPromise = null;
      throw err;
    }
  })();

  return synthPromise;
}

self.addEventListener('message', (event: MessageEvent<WorkerInbound>) => {
  const msg = event.data;
  if (!msg) return;

  if (msg.type === 'init') {
    const alreadyReady = loadedSynth !== null;
    ensureEngine()
      .then(() => {
        post({
          type: 'ready',
          id: msg.id,
          source: alreadyReady ? 'cache' : detectedSource,
          downloadMs: alreadyReady ? 0 : lastDownloadMs,
          initMs: alreadyReady ? 0 : lastInitMs,
        });
      })
      .catch((err: unknown) => {
        post({
          type: 'error',
          id: msg.id,
          message: err instanceof Error ? err.message : 'ENGINE_INIT_FAILED',
        });
      });
    return;
  }

  if (msg.type === 'synthesize') {
    ensureEngine()
      .then(async (synth) => {
        const t0 = performance.now();
        const out = await synth(msg.text);
        const synthMs = Math.round(performance.now() - t0);
        // Transfer raw Float32Array backing buffer zero-copy when unshared
        const pcm = new Float32Array(out.audio);
        post(
          {
            type: 'audio',
            id: msg.id,
            audio: pcm,
            samplingRate: out.sampling_rate || 16000,
            synthMs,
          },
          [pcm.buffer]
        );
      })
      .catch((err: unknown) => {
        post({
          type: 'error',
          id: msg.id,
          message: err instanceof Error ? err.message : 'SYNTH_FAILED',
        });
      });
  }
});
