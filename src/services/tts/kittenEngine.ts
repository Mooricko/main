/**
 * KittenTTS v0.8 Local Neural TTS Engine Adapter (English, 24 kHz ONNX)
 *
 * Reuses the extension's single `onnxruntime-web` installation (via `ortLoader.ts`
 * pointing to `chrome.runtime.getURL('wasm/')`) and local eSpeak-NG WASM phonemizer
 * (`espeak-phonemizer` with voice `en-us`)—zero duplicate ORT runtimes, zero Node polyfills.
 *
 * Runtime Constraints:
 * - Forces `'wasm'` execution provider for ALL int8 models (`micro`, `mini`, `nano-int8`),
 *   because their quantized ops (`MatMulInteger`, `ConvInteger`, `DynamicQuantizeLSTM`)
 *   are NOT supported by WebGPU in ONNX Runtime Web.
 * - Allows optional WebGPU ONLY on FP32 `onnx-community/KittenTTS-Nano-v0.8-ONNX` (`nano-fp32`),
 *   with automatic fallback to WASM (including NaN-output fallback).
 * - Defaults to `numThreads = 1` unless `crossOriginIsolated` (`SharedArrayBuffer`) is available.
 * - Strict language isolation: English only. Farsi/RTL always remains on Farsi engines.
 */

import {
  FarsiTtsOptions,
  KittenCacheInfo,
  KittenModelSize,
  KittenVoiceId,
  PiperErrorCategory,
  SynthesisResult,
  TtsEngine,
  isKittenModelSize,
  isKittenVoice,
} from './types';
import { getOrt } from './ortLoader';
import {
  AudioPlaybackHandle,
  encodePcmWav,
  playAudioBlob,
  playPcmFloat32WebAudio,
} from './audioUtils';
import { phonemizeEnglishWithEspeak } from './phonemizer/espeakPhonemizer';
import {
  KITTEN_MAX_CHUNK_CHARS,
  KITTEN_SAMPLE_RATE,
  KITTEN_TRAILING_TRIM_SAMPLES,
  KITTEN_TRIM_MIN_LENGTH,
  NpyArray,
  chunkKittenText,
  isKittenSupportedLanguage,
  parseVoicesNpz,
  tokenizeKittenPhonemes,
} from './kittenFrontend';

export const KITTEN_CACHE_NAME = 'kittentts-models-v1';
export const DEFAULT_KITTEN_MODEL_SIZE: KittenModelSize = 'micro';
export const DEFAULT_KITTEN_VOICE: KittenVoiceId = 'Bella';
export const SAMPLE_KITTEN_TEXT =
  'Kitten TTS neural speech is active locally at twenty four kilohertz. Ready to focus and read.';

export interface KittenModelSpec {
  id: KittenModelSize;
  label: string;
  shortLabel: string;
  repoId: string;
  modelFile: string;
  voicesFile: string;
  configFile: string;
  quantization: 'int8' | 'fp32';
  allowWebGpu: boolean;
  estimatedSizeBytes: number;
  sizeLabel: string;
  description: string;
  speedPriors: Record<string, number>;
}

const HF_RESOLVE = 'https://huggingface.co';

export const KITTEN_MODEL_CATALOG: Record<KittenModelSize, KittenModelSpec> = {
  'nano-int8': {
    id: 'nano-int8',
    label: 'Nano (int8 · ~25 MB)',
    shortLabel: 'Nano int8',
    repoId: 'KittenML/kitten-tts-nano-0.8-int8',
    modelFile: 'kitten_tts_nano_v0_8.onnx',
    voicesFile: 'voices.npz',
    configFile: 'config.json',
    quantization: 'int8',
    allowWebGpu: false,
    estimatedSizeBytes: 28 * 1024 * 1024,
    sizeLabel: '~25 MB',
    description: 'Smallest footprint · WASM only',
    speedPriors: {
      'expr-voice-2-f': 0.8,
      'expr-voice-2-m': 0.8,
      'expr-voice-3-f': 0.8,
      'expr-voice-3-m': 0.8,
      'expr-voice-4-f': 0.8,
      'expr-voice-4-m': 0.9,
      'expr-voice-5-f': 0.8,
      'expr-voice-5-m': 0.8,
    },
  },
  'nano-fp32': {
    id: 'nano-fp32',
    label: 'Nano FP32 (~56 MB · WebGPU)',
    shortLabel: 'Nano FP32',
    repoId: 'onnx-community/KittenTTS-Nano-v0.8-ONNX',
    modelFile: 'onnx/model.onnx',
    voicesFile: 'voices.npz',
    configFile: 'kitten_config.json',
    quantization: 'fp32',
    allowWebGpu: true,
    estimatedSizeBytes: 60 * 1024 * 1024,
    sizeLabel: '~56 MB',
    description: 'FP32 · Optional WebGPU + WASM fallback',
    speedPriors: {
      'expr-voice-2-f': 0.8,
      'expr-voice-2-m': 0.8,
      'expr-voice-3-f': 0.8,
      'expr-voice-3-m': 0.8,
      'expr-voice-4-f': 0.8,
      'expr-voice-4-m': 0.9,
      'expr-voice-5-f': 0.8,
      'expr-voice-5-m': 0.8,
    },
  },
  micro: {
    id: 'micro',
    label: 'Micro (int8 · ~41 MB · Default)',
    shortLabel: 'Micro (Default)',
    repoId: 'onnx-community/KittenTTS-Micro-v0.8-ONNX',
    modelFile: 'onnx/model.onnx',
    voicesFile: 'voices.npz',
    configFile: 'kitten_config.json',
    quantization: 'int8',
    allowWebGpu: false,
    estimatedSizeBytes: 45 * 1024 * 1024,
    sizeLabel: '~41 MB',
    description: 'Balanced speed & fidelity · WASM only',
    speedPriors: {},
  },
  mini: {
    id: 'mini',
    label: 'Mini (int8 · ~80 MB)',
    shortLabel: 'Mini',
    repoId: 'onnx-community/KittenTTS-Mini-v0.8-ONNX',
    modelFile: 'onnx/model.onnx',
    voicesFile: 'voices.npz',
    configFile: 'kitten_config.json',
    quantization: 'int8',
    allowWebGpu: false,
    estimatedSizeBytes: 82 * 1024 * 1024,
    sizeLabel: '~80 MB',
    description: 'Highest KittenTTS quality · WASM only',
    speedPriors: {},
  },
};

export const KITTEN_MODEL_LIST: readonly KittenModelSpec[] = [
  KITTEN_MODEL_CATALOG['nano-int8'],
  KITTEN_MODEL_CATALOG['nano-fp32'],
  KITTEN_MODEL_CATALOG.micro,
  KITTEN_MODEL_CATALOG.mini,
];

export interface KittenVoiceMeta {
  id: KittenVoiceId;
  exprKey: string;
  gender: 'Female' | 'Male';
  description: string;
}

export const KITTEN_VOICE_CATALOG: readonly KittenVoiceMeta[] = [
  { id: 'Bella', exprKey: 'expr-voice-2-f', gender: 'Female', description: 'Warm, expressive narrator' },
  { id: 'Jasper', exprKey: 'expr-voice-2-m', gender: 'Male', description: 'Clear, steady reading voice' },
  { id: 'Luna', exprKey: 'expr-voice-3-f', gender: 'Female', description: 'Soft, calm focus voice' },
  { id: 'Bruno', exprKey: 'expr-voice-3-m', gender: 'Male', description: 'Deep, resonant narrator' },
  { id: 'Rosie', exprKey: 'expr-voice-4-f', gender: 'Female', description: 'Bright, upbeat cadence' },
  { id: 'Hugo', exprKey: 'expr-voice-4-m', gender: 'Male', description: 'Crisp, articulate male' },
  { id: 'Kiki', exprKey: 'expr-voice-5-f', gender: 'Female', description: 'Lively conversational female' },
  { id: 'Leo', exprKey: 'expr-voice-5-m', gender: 'Male', description: 'Natural everyday male' },
];

export const KITTEN_VOICE_ALIAS_MAP: Record<KittenVoiceId, string> = {
  Bella: 'expr-voice-2-f',
  Jasper: 'expr-voice-2-m',
  Luna: 'expr-voice-3-f',
  Bruno: 'expr-voice-3-m',
  Rosie: 'expr-voice-4-f',
  Hugo: 'expr-voice-4-m',
  Kiki: 'expr-voice-5-f',
  Leo: 'expr-voice-5-m',
};

export interface KittenUtteranceChunk {
  sentence: string;
  index: number;
  total: number;
  pcm: Float32Array;
  sampleRate: number;
  durationMs: number;
}

export function getKittenAssetUrls(modelSize: KittenModelSize): {
  modelUrl: string;
  voicesUrl: string;
  configUrl: string;
} {
  const spec = KITTEN_MODEL_CATALOG[modelSize];
  const base = `${HF_RESOLVE}/${spec.repoId}/resolve/main`;
  return {
    modelUrl: `${base}/${spec.modelFile}`,
    voicesUrl: `${base}/${spec.voicesFile}`,
    configUrl: `${base}/${spec.configFile}`,
  };
}

/**
 * Peak-limits waveform at 0.99 to prevent Int16 clipping during WAV export or Web Audio playback.
 */
export function limitKittenPeak(samples: Float32Array, ceiling: number = 0.99): Float32Array {
  let maxAbs = 0;
  for (let i = 0; i < samples.length; i++) {
    const v = Math.abs(samples[i]);
    if (v > maxAbs) maxAbs = v;
  }
  if (maxAbs <= ceiling || maxAbs === 0) {
    return samples;
  }
  const scale = ceiling / maxAbs;
  const out = new Float32Array(samples.length);
  for (let i = 0; i < samples.length; i++) {
    out[i] = samples[i] * scale;
  }
  return out;
}

function classifyKittenError(err: unknown): { category: PiperErrorCategory; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown KittenTTS error');
  const lower = raw.toLowerCase();

  if (
    lower.includes('failed to fetch') ||
    lower.includes('network') ||
    lower.includes('offline') ||
    lower.includes('err_internet') ||
    lower.includes('http 4') ||
    lower.includes('http 5')
  ) {
    return {
      category: 'DOWNLOAD_FAILED',
      message: `KittenTTS model download failed (offline or network unavailable): ${raw}`,
    };
  }

  if (
    lower.includes('out of memory') ||
    lower.includes('oom') ||
    lower.includes('allocation') ||
    lower.includes('rangeerror')
  ) {
    return {
      category: 'INIT_FAILED',
      message: `KittenTTS ran out of memory loading ONNX weights: ${raw}`,
    };
  }

  if (
    lower.includes('wasm') ||
    lower.includes('webassembly') ||
    lower.includes('csp') ||
    lower.includes('compile') ||
    lower.includes('onnx')
  ) {
    return {
      category: 'INIT_FAILED',
      message: `KittenTTS WASM runtime failed to initialize: ${raw}`,
    };
  }

  return {
    category: 'INFERENCE_FAILED',
    message: raw,
  };
}

export class KittenTtsEngine implements TtsEngine {
  public readonly name = 'KittenTTS v0.8 (ONNX 24kHz)';
  public readonly engineType = 'kitten' as const;

  private defaultVoice: KittenVoiceId = DEFAULT_KITTEN_VOICE;
  private modelSize: KittenModelSize = DEFAULT_KITTEN_MODEL_SIZE;

  private session: any = null;
  private loadedModelSize: KittenModelSize | null = null;
  private voicesMap: Map<string, NpyArray> | null = null;
  private activeSpeedPriors: Record<string, number> = {};
  private activeDevice: 'wasm' | 'webgpu' = 'wasm';

  private initPromise: Promise<boolean> | null = null;
  private isInitialized: boolean = false;
  private speaking: boolean = false;
  private activePlaybackHandle: AudioPlaybackHandle | null = null;
  private activeAbortController: AbortController | null = null;
  private activeSynthGeneration: number = 0;

  private cacheListeners: Set<(info: KittenCacheInfo) => void> = new Set();
  private cacheInfo: KittenCacheInfo = {
    status: 'not_cached',
    modelSize: DEFAULT_KITTEN_MODEL_SIZE,
    modelName: KITTEN_MODEL_CATALOG[DEFAULT_KITTEN_MODEL_SIZE].repoId,
    quantization: KITTEN_MODEL_CATALOG[DEFAULT_KITTEN_MODEL_SIZE].quantization,
    activeDevice: 'wasm',
    sizeBytes: 0,
    downloadProgress: 0,
    cachedModels: [],
    isOfflineReady: false,
  };

  // Test injection hooks (zero production impact)
  private ortOverride: any = null;
  private fetchOverride: typeof fetch | null = null;
  private cacheStorageOverride: CacheStorage | null = null;
  private phonemizerOverride: ((text: string) => Promise<string>) | null = null;
  private audioContextOverride: AudioContext | null = null;
  private webGpuAvailableOverride: boolean | null = null;

  public setTestOverrides(overrides: {
    ortOverride?: any;
    fetchOverride?: typeof fetch | null;
    cacheStorageOverride?: CacheStorage | null;
    phonemizerOverride?: ((text: string) => Promise<string>) | null;
    audioContextOverride?: AudioContext | null;
    webGpuAvailableOverride?: boolean | null;
  }): void {
    if ('ortOverride' in overrides) this.ortOverride = overrides.ortOverride ?? null;
    if ('fetchOverride' in overrides) this.fetchOverride = overrides.fetchOverride ?? null;
    if ('cacheStorageOverride' in overrides) this.cacheStorageOverride = overrides.cacheStorageOverride ?? null;
    if ('phonemizerOverride' in overrides) this.phonemizerOverride = overrides.phonemizerOverride ?? null;
    if ('audioContextOverride' in overrides) this.audioContextOverride = overrides.audioContextOverride ?? null;
    if ('webGpuAvailableOverride' in overrides) this.webGpuAvailableOverride = overrides.webGpuAvailableOverride ?? null;
  }

  public resetForTesting(): void {
    this.dispose();
    this.defaultVoice = DEFAULT_KITTEN_VOICE;
    this.modelSize = DEFAULT_KITTEN_MODEL_SIZE;
    this.activeDevice = 'wasm';
    this.ortOverride = null;
    this.fetchOverride = null;
    this.cacheStorageOverride = null;
    this.phonemizerOverride = null;
    this.audioContextOverride = null;
    this.webGpuAvailableOverride = null;
    this.cacheListeners.clear();
    this.cacheInfo = {
      status: 'not_cached',
      modelSize: DEFAULT_KITTEN_MODEL_SIZE,
      modelName: KITTEN_MODEL_CATALOG[DEFAULT_KITTEN_MODEL_SIZE].repoId,
      quantization: KITTEN_MODEL_CATALOG[DEFAULT_KITTEN_MODEL_SIZE].quantization,
      activeDevice: 'wasm',
      sizeBytes: 0,
      downloadProgress: 0,
      cachedModels: [],
      isOfflineReady: false,
    };
  }

  public getDefaultVoice(): KittenVoiceId {
    return this.defaultVoice;
  }

  public setDefaultVoice(voice: KittenVoiceId): void {
    if (isKittenVoice(voice)) {
      this.defaultVoice = voice;
    }
  }

  public getModelSize(): KittenModelSize {
    return this.modelSize;
  }

  public setModelSize(size: KittenModelSize): void {
    if (!isKittenModelSize(size) || size === this.modelSize) return;
    this.modelSize = size;
    // Release the previous ONNX session to free WASM memory when switching model variants
    if (this.loadedModelSize && this.loadedModelSize !== size) {
      void this.release();
    }
    const spec = KITTEN_MODEL_CATALOG[size];
    this.updateCacheInfo({
      ...this.cacheInfo,
      modelSize: size,
      modelName: spec.repoId,
      quantization: spec.quantization,
      status: 'not_cached',
      downloadProgress: 0,
      isOfflineReady: false,
    });
    void this.checkCache(undefined, size);
  }

  public getActiveDevice(): 'wasm' | 'webgpu' {
    return this.activeDevice;
  }

  public isReady(): boolean {
    return (
      this.isInitialized &&
      this.session !== null &&
      this.voicesMap !== null &&
      this.loadedModelSize === this.modelSize
    );
  }

  public async detectWebGpuSupport(): Promise<boolean> {
    if (this.webGpuAvailableOverride !== null) {
      return this.webGpuAvailableOverride;
    }
    try {
      const nav = typeof navigator !== 'undefined' ? (navigator as any) : null;
      if (!nav?.gpu || typeof nav.gpu.requestAdapter !== 'function') {
        return false;
      }
      const adapter = await nav.gpu.requestAdapter();
      return Boolean(adapter);
    } catch {
      return false;
    }
  }

  private resolveCacheStorage(override?: CacheStorage): CacheStorage | null {
    if (override) return override;
    if (this.cacheStorageOverride) return this.cacheStorageOverride;
    if (typeof caches !== 'undefined' && typeof caches.open === 'function') {
      return caches;
    }
    return null;
  }

  private updateCacheInfo(next: KittenCacheInfo): void {
    this.cacheInfo = next;
    this.cacheListeners.forEach((cb) => {
      try {
        cb(next);
      } catch {}
    });
  }

  private broadcastDownloadProgress(progress: {
    file: string;
    fileLoadedBytes: number;
    fileTotalBytes: number;
    totalLoadedBytes: number;
    totalExpectedBytes: number;
    percent: number;
    cached: boolean;
    modelSize: KittenModelSize;
  }): void {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage(
          {
            target: 'TTS_CLIENT',
            action: 'DOWNLOAD_PROGRESS',
            type: 'DOWNLOAD_PROGRESS',
            engine: 'kitten',
            ...progress,
          },
          () => {
            if (chrome.runtime.lastError) {
              // ignore when no receiver is listening
            }
          }
        );
      }
    } catch {}
  }

  public reportExternalDownloadProgress(progress: {
    file: string;
    totalLoadedBytes: number;
    totalExpectedBytes: number;
    percent: number;
    cached: boolean;
    modelSize?: KittenModelSize;
  }): void {
    const size = progress.modelSize && isKittenModelSize(progress.modelSize)
      ? progress.modelSize
      : this.modelSize;
    const spec = KITTEN_MODEL_CATALOG[size];
    const done = progress.percent >= 100;
    this.updateCacheInfo({
      ...this.cacheInfo,
      status: done ? 'ready' : 'downloading',
      modelSize: size,
      modelName: spec.repoId,
      quantization: spec.quantization,
      sizeBytes: done
        ? Math.max(progress.totalLoadedBytes, this.cacheInfo.sizeBytes)
        : this.cacheInfo.sizeBytes,
      loadedBytes: progress.totalLoadedBytes,
      totalBytes: progress.totalExpectedBytes || spec.estimatedSizeBytes,
      downloadProgress: Math.max(0, Math.min(100, Math.round(progress.percent))),
      statusDetail: done
        ? `KittenTTS ${spec.shortLabel} cached and ready offline`
        : `Downloading ${progress.file}...`,
      lastUpdated: Date.now(),
      isOfflineReady: done ? true : this.cacheInfo.isOfflineReady,
    });
  }

  public subscribeCache(cb: (info: KittenCacheInfo) => void): () => void {
    this.cacheListeners.add(cb);
    try {
      cb(this.cacheInfo);
    } catch {}
    if (this.cacheInfo.status === 'not_cached') {
      void this.checkCache();
    }
    return () => {
      this.cacheListeners.delete(cb);
    };
  }

  public async checkCache(
    cacheStorage?: CacheStorage,
    targetSize?: KittenModelSize
  ): Promise<KittenCacheInfo> {
    if (this.cacheInfo.status === 'downloading') {
      return this.cacheInfo;
    }

    const size = targetSize && isKittenModelSize(targetSize) ? targetSize : this.modelSize;
    const spec = KITTEN_MODEL_CATALOG[size];
    const storage = this.resolveCacheStorage(cacheStorage);
    if (!storage) {
      return this.cacheInfo;
    }

    try {
      const cache = await storage.open(KITTEN_CACHE_NAME);
      const cachedModels: KittenModelSize[] = [];
      let selectedBytes = 0;
      let selectedReady = false;

      for (const candidate of KITTEN_MODEL_LIST) {
        const urls = getKittenAssetUrls(candidate.id);
        const [mResp, vResp] = await Promise.all([
          cache.match(urls.modelUrl),
          cache.match(urls.voicesUrl),
        ]);
        if (mResp && vResp) {
          cachedModels.push(candidate.id);
          if (candidate.id === size) {
            selectedReady = true;
            for (const resp of [mResp, vResp]) {
              const cl = Number(resp.headers?.get?.('content-length') || '0');
              if (Number.isFinite(cl) && cl > 0) {
                selectedBytes += cl;
              } else if (typeof resp.clone === 'function') {
                try {
                  const buf = await resp.clone().arrayBuffer();
                  selectedBytes += buf.byteLength;
                } catch {}
              }
            }
          }
        }
      }

      const next: KittenCacheInfo = {
        status: selectedReady ? 'ready' : 'not_cached',
        modelSize: size,
        modelName: spec.repoId,
        quantization: spec.quantization,
        activeDevice: this.activeDevice,
        sizeBytes: selectedBytes,
        loadedBytes: selectedBytes,
        totalBytes: selectedBytes || spec.estimatedSizeBytes,
        cachedModels,
        downloadProgress: selectedReady ? 100 : 0,
        lastUpdated: Date.now(),
        isOfflineReady: selectedReady,
      };
      this.updateCacheInfo(next);
      return next;
    } catch {
      return this.cacheInfo;
    }
  }

  public async clearCache(cacheStorage?: CacheStorage): Promise<void> {
    await this.release();

    const storage = this.resolveCacheStorage(cacheStorage);
    if (storage) {
      try {
        if (typeof storage.delete === 'function') {
          await storage.delete(KITTEN_CACHE_NAME);
        } else {
          const cache = await storage.open(KITTEN_CACHE_NAME);
          const keys = await cache.keys();
          await Promise.all(keys.map((k) => cache.delete(k)));
        }
      } catch (err) {
        console.warn('[KittenTtsEngine] Failed to clear cache:', err);
      }
    }

    const spec = KITTEN_MODEL_CATALOG[this.modelSize];
    this.updateCacheInfo({
      status: 'not_cached',
      modelSize: this.modelSize,
      modelName: spec.repoId,
      quantization: spec.quantization,
      activeDevice: 'wasm',
      sizeBytes: 0,
      loadedBytes: 0,
      totalBytes: 0,
      cachedModels: [],
      downloadProgress: 0,
      isOfflineReady: false,
    });
  }

  /**
   * Downloads and caches an asset into `kittentts-models-v1` with streaming byte progress.
   */
  private async fetchAndCacheAsset(
    url: string,
    fileName: string,
    cache: Cache | null,
    onBytes: (loaded: number, total: number, cached: boolean) => void
  ): Promise<ArrayBuffer> {
    if (cache) {
      try {
        const cachedResp = await cache.match(url);
        if (cachedResp) {
          const buf = await cachedResp.arrayBuffer();
          onBytes(buf.byteLength, buf.byteLength, true);
          return buf;
        }
      } catch {}
    }

    const fetchFn = this.fetchOverride || fetch;
    const response = await fetchFn(url);
    if (!response.ok) {
      throw new Error(`HTTP ${response.status} while downloading ${fileName}`);
    }

    const headerLen = Number(response.headers?.get?.('content-length') || '0');
    const contentLength = Number.isFinite(headerLen) && headerLen > 0 ? headerLen : 0;

    let buffer: ArrayBuffer;
    if (response.body && typeof response.body.getReader === 'function') {
      const reader = response.body.getReader();
      const chunks: Uint8Array[] = [];
      let received = 0;

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        if (value) {
          chunks.push(value);
          received += value.byteLength;
          onBytes(received, Math.max(contentLength, received), false);
        }
      }

      const combined = new Uint8Array(received);
      let offset = 0;
      for (const chunk of chunks) {
        combined.set(chunk, offset);
        offset += chunk.byteLength;
      }
      buffer = combined.buffer;
    } else {
      buffer = await response.arrayBuffer();
      onBytes(buffer.byteLength, Math.max(contentLength, buffer.byteLength), false);
    }

    if (cache) {
      try {
        const headers = new Headers({
          'content-type': fileName.endsWith('.json')
            ? 'application/json'
            : 'application/octet-stream',
          'content-length': String(buffer.byteLength),
        });
        await cache.put(url, new Response(buffer.slice(0), { status: 200, headers }));
      } catch (cacheErr) {
        console.warn(`[KittenTtsEngine] Could not cache ${fileName}:`, cacheErr);
      }
    }

    return buffer;
  }

  private async loadOrtRuntime(): Promise<any> {
    if (this.ortOverride) {
      return this.ortOverride;
    }
    const ort = await getOrt();
    if (!ort || !ort.InferenceSession) {
      throw new Error('ONNX Runtime Web failed to load');
    }
    return ort;
  }

  /**
   * Creates an ONNX InferenceSession enforcing KittenTTS v0.8 execution provider constraints:
   * - Int8 models (`micro`, `mini`, `nano-int8`) ALWAYS use `['wasm']` (WebGPU lacks
   *   `MatMulInteger`, `ConvInteger`, `DynamicQuantizeLSTM`).
   * - FP32 `nano-fp32` optionally tries `['webgpu']` when available, automatically falling back to `['wasm']`.
   */
  private async createSessionForSpec(
    ort: any,
    modelBytes: Uint8Array,
    spec: KittenModelSpec,
    preferWebGpu: boolean = true
  ): Promise<{ session: any; device: 'wasm' | 'webgpu' }> {
    const canTryWebGpu = spec.allowWebGpu && spec.quantization === 'fp32' && preferWebGpu;
    if (canTryWebGpu && (await this.detectWebGpuSupport())) {
      try {
        const session = await ort.InferenceSession.create(modelBytes, {
          executionProviders: ['webgpu'],
        });
        return { session, device: 'webgpu' };
      } catch (webGpuErr) {
        console.warn(
          `[KittenTtsEngine] WebGPU session creation failed for ${spec.id}, falling back to WASM:`,
          webGpuErr
        );
      }
    }

    const session = await ort.InferenceSession.create(modelBytes, {
      executionProviders: ['wasm'],
    });
    return { session, device: 'wasm' };
  }

  public async initialize(): Promise<void> {
    const ok = await this.init();
    if (!ok) {
      throw new Error(this.cacheInfo.errorMessage || 'Failed to initialize KittenTTS engine');
    }
  }

  public async init(options?: {
    modelSize?: KittenModelSize;
    onDownloadProgress?: FarsiTtsOptions['onDownloadProgress'];
    forceReload?: boolean;
    preferWebGpu?: boolean;
  }): Promise<boolean> {
    const targetSize: KittenModelSize =
      options?.modelSize && isKittenModelSize(options.modelSize)
        ? options.modelSize
        : this.modelSize;

    if (targetSize !== this.modelSize) {
      this.modelSize = targetSize;
    }

    if (
      this.isInitialized &&
      this.session &&
      this.voicesMap &&
      this.loadedModelSize === targetSize &&
      !options?.forceReload
    ) {
      return true;
    }

    if (this.initPromise && !options?.forceReload && this.loadedModelSize === targetSize) {
      return this.initPromise;
    }

    // Release any previously loaded variant before loading a new one to free WASM memory
    if (this.session && this.loadedModelSize && this.loadedModelSize !== targetSize) {
      await this.release();
    }

    const spec = KITTEN_MODEL_CATALOG[targetSize];
    const urls = getKittenAssetUrls(targetSize);

    const promise = (async (): Promise<boolean> => {
      try {
        const storage = this.resolveCacheStorage();
        const cache = storage ? await storage.open(KITTEN_CACHE_NAME).catch(() => null) : null;

        let modelLoaded = 0;
        let modelTotal = spec.estimatedSizeBytes;
        let voicesLoaded = 0;
        let voicesTotal = 3.3 * 1024 * 1024;
        let lastBroadcastPct = -1;

        this.updateCacheInfo({
          ...this.cacheInfo,
          status: 'downloading',
          modelSize: targetSize,
          modelName: spec.repoId,
          quantization: spec.quantization,
          downloadProgress: 0,
          statusDetail: `Preparing KittenTTS ${spec.shortLabel}...`,
          errorMessage: undefined,
          errorCategory: undefined,
        });

        const emitProgress = (file: string, fileLoaded: number, fileTotal: number, cached: boolean) => {
          const totalLoaded = modelLoaded + voicesLoaded;
          const totalExpected = Math.max(modelTotal + voicesTotal, totalLoaded, 1);
          const pct = Math.min(99, Math.round((totalLoaded / totalExpected) * 100));

          if (pct === lastBroadcastPct && !cached) return;
          lastBroadcastPct = pct;

          const payload = {
            file,
            fileLoadedBytes: fileLoaded,
            fileTotalBytes: fileTotal,
            totalLoadedBytes: totalLoaded,
            totalExpectedBytes: totalExpected,
            percent: pct,
            cached,
            modelSize: targetSize,
          };

          this.updateCacheInfo({
            ...this.cacheInfo,
            status: 'downloading',
            modelSize: targetSize,
            modelName: spec.repoId,
            quantization: spec.quantization,
            sizeBytes: totalLoaded,
            loadedBytes: totalLoaded,
            totalBytes: totalExpected,
            downloadProgress: pct,
            statusDetail: cached
              ? `Loading cached ${file}...`
              : `Downloading ${file} (${pct}%)`,
            lastUpdated: Date.now(),
          });

          options?.onDownloadProgress?.(payload);
          this.broadcastDownloadProgress(payload);
        };

        const [modelBuf, voicesBuf, configBuf] = await Promise.all([
          this.fetchAndCacheAsset(urls.modelUrl, spec.modelFile, cache, (loaded, total, cached) => {
            modelLoaded = loaded;
            if (total > 0) modelTotal = total;
            emitProgress(spec.modelFile, loaded, total, cached);
          }),
          this.fetchAndCacheAsset(urls.voicesUrl, spec.voicesFile, cache, (loaded, total, cached) => {
            voicesLoaded = loaded;
            if (total > 0) voicesTotal = total;
            emitProgress(spec.voicesFile, loaded, total, cached);
          }),
          this.fetchAndCacheAsset(urls.configUrl, spec.configFile, cache, () => {}).catch(() => null),
        ]);

        // Parse optional config.json / kitten_config.json for speed_priors
        let speedPriors: Record<string, number> = { ...spec.speedPriors };
        if (configBuf) {
          try {
            const parsedCfg = JSON.parse(new TextDecoder().decode(new Uint8Array(configBuf)));
            if (parsedCfg?.speed_priors && typeof parsedCfg.speed_priors === 'object') {
              speedPriors = { ...speedPriors, ...parsedCfg.speed_priors };
            }
          } catch {}
        }

        const parsedVoices = await parseVoicesNpz(voicesBuf);
        if (parsedVoices.size === 0) {
          throw new Error('KittenTTS voices.npz contained no voice embeddings');
        }

        const ort = await this.loadOrtRuntime();
        const { session, device } = await this.createSessionForSpec(
          ort,
          new Uint8Array(modelBuf),
          spec,
          options?.preferWebGpu ?? true
        );

        this.session = session;
        this.voicesMap = parsedVoices;
        this.activeSpeedPriors = speedPriors;
        this.loadedModelSize = targetSize;
        this.activeDevice = device;
        this.isInitialized = true;

        const totalSize = modelBuf.byteLength + voicesBuf.byteLength;
        const postCache = await this.checkCache(undefined, targetSize);
        if (!postCache.isOfflineReady) {
          this.updateCacheInfo({
            status: 'ready',
            modelSize: targetSize,
            modelName: spec.repoId,
            quantization: spec.quantization,
            activeDevice: device,
            sizeBytes: totalSize,
            loadedBytes: totalSize,
            totalBytes: totalSize,
            cachedModels: Array.from(new Set([...(this.cacheInfo.cachedModels || []), targetSize])),
            downloadProgress: 100,
            statusDetail: `KittenTTS ${spec.shortLabel} ready (${device.toUpperCase()})`,
            lastUpdated: Date.now(),
            isOfflineReady: true,
          });
        } else {
          this.updateCacheInfo({
            ...postCache,
            activeDevice: device,
            statusDetail: `KittenTTS ${spec.shortLabel} ready (${device.toUpperCase()})`,
          });
        }

        const finalPayload = {
          file: spec.modelFile,
          fileLoadedBytes: modelBuf.byteLength,
          fileTotalBytes: modelBuf.byteLength,
          totalLoadedBytes: totalSize,
          totalExpectedBytes: totalSize,
          percent: 100,
          cached: false,
          modelSize: targetSize,
        };
        options?.onDownloadProgress?.(finalPayload);
        this.broadcastDownloadProgress(finalPayload);

        return true;
      } catch (err) {
        const classified = classifyKittenError(err);
        this.isInitialized = false;
        this.session = null;
        this.loadedModelSize = null;
        this.updateCacheInfo({
          ...this.cacheInfo,
          status: 'error',
          modelSize: targetSize,
          modelName: spec.repoId,
          quantization: spec.quantization,
          errorMessage: classified.message,
          errorCategory: classified.category,
          isOfflineReady: false,
        });
        console.warn('[KittenTtsEngine] Init failed:', classified.message);
        return false;
      } finally {
        this.initPromise = null;
      }
    })();

    this.initPromise = promise;
    return promise;
  }

  private async phonemizeChunk(chunkText: string): Promise<string> {
    if (this.phonemizerOverride) {
      return this.phonemizerOverride(chunkText);
    }
    return phonemizeEnglishWithEspeak(chunkText, 'en-us');
  }

  private resolveVoiceEmbedding(voice: KittenVoiceId): { key: string; array: NpyArray } {
    if (!this.voicesMap || this.voicesMap.size === 0) {
      throw new Error('KittenTTS voice embeddings are not loaded');
    }
    const exprKey = KITTEN_VOICE_ALIAS_MAP[voice] || KITTEN_VOICE_ALIAS_MAP[DEFAULT_KITTEN_VOICE];
    const direct = this.voicesMap.get(exprKey) || this.voicesMap.get(voice);
    if (direct) {
      return { key: exprKey, array: direct };
    }
    const firstEntry = this.voicesMap.entries().next().value;
    if (!firstEntry) {
      throw new Error(`KittenTTS voice "${voice}" not found in voices.npz`);
    }
    return { key: firstEntry[0], array: firstEntry[1] };
  }

  private async runInferenceOnChunk(
    ort: any,
    chunkText: string,
    voice: KittenVoiceId,
    speed: number
  ): Promise<Float32Array> {
    if (!this.session) {
      throw new Error('KittenTTS ONNX session is not initialized');
    }

    const phonemes = await this.phonemizeChunk(chunkText);
    const inputIds = tokenizeKittenPhonemes(phonemes);

    const { key: exprKey, array: voiceArray } = this.resolveVoiceEmbedding(voice);
    const numRows = voiceArray.shape[0] || 1;
    const styleDim = voiceArray.shape[1] || voiceArray.data.length;
    const refId = Math.min(chunkText.length, Math.max(0, numRows - 1));
    const styleSlice = voiceArray.data.slice(refId * styleDim, (refId + 1) * styleDim);

    const prior = this.activeSpeedPriors[exprKey] ?? 1.0;
    const effectiveSpeed = Math.max(0.4, Math.min(2.5, speed * prior));

    const feeds = {
      input_ids: new ort.Tensor('int64', BigInt64Array.from(inputIds.map((id) => BigInt(id))), [
        1,
        inputIds.length,
      ]),
      style: new ort.Tensor('float32', styleSlice, [1, styleDim]),
      speed: new ort.Tensor('float32', new Float32Array([effectiveSpeed]), [1]),
    };

    const results = await this.session.run(feeds);
    const outputName =
      Array.isArray(this.session.outputNames) && this.session.outputNames.length > 0
        ? this.session.outputNames[0]
        : Object.keys(results)[0];
    const outputTensor = results[outputName];
    const rawAudio = outputTensor?.data as Float32Array | number[] | undefined;

    if (!rawAudio || rawAudio.length === 0) {
      throw new Error('KittenTTS ONNX inference produced empty audio');
    }

    const floatSamples =
      rawAudio instanceof Float32Array ? rawAudio : Float32Array.from(rawAudio);

    // WebGPU FP32 safeguard: some drivers produce NaN outputs on StyleTTS2; retry on WASM automatically
    // without cancelling the active utterance generation.
    if (this.activeDevice === 'webgpu' && Number.isNaN(floatSamples[0])) {
      console.warn('[KittenTtsEngine] WebGPU produced NaN audio; recreating session on WASM...');
      await this.releaseSessionOnly();
      const ok = await this.init({
        modelSize: this.modelSize,
        forceReload: true,
        preferWebGpu: false,
      });
      if (!ok || !this.session) {
        throw new Error('KittenTTS WASM fallback after WebGPU NaN failed');
      }
      return this.runInferenceOnChunk(ort, chunkText, voice, speed);
    }

    // Trim trailing synthesis silence tail on longer clips (matching official KittenTTS v0.8 post-processing)
    const trimmed =
      floatSamples.length > KITTEN_TRIM_MIN_LENGTH
        ? floatSamples.subarray(0, floatSamples.length - KITTEN_TRAILING_TRIM_SAMPLES)
        : floatSamples;

    return limitKittenPeak(trimmed, 0.99);
  }

  private async synthesizeSingleChunk(
    ort: any,
    sentence: string,
    index: number,
    total: number,
    voice: KittenVoiceId,
    speed: number,
    synthGen: number,
    signal: AbortSignal
  ): Promise<KittenUtteranceChunk | null> {
    if (signal.aborted || this.activeSynthGeneration !== synthGen) {
      return null;
    }

    const pcm = await this.runInferenceOnChunk(ort, sentence, voice, speed);

    if (signal.aborted || this.activeSynthGeneration !== synthGen) {
      return null;
    }

    const durationMs = Math.round((pcm.length / KITTEN_SAMPLE_RATE) * 1000);
    return {
      sentence,
      index,
      total,
      pcm,
      sampleRate: KITTEN_SAMPLE_RATE,
      durationMs,
    };
  }

  /**
   * Pipelined sentence-by-sentence async generator.
   * Starts synthesizing chunk `i + 1` in the background immediately before yielding
   * chunk `i`, so playback begins on chunk 1 while subsequent chunks generate concurrently.
   * Calling `stop()` / `abort()` immediately cancels queued chunks.
   */
  public async *synthesizeUtterances(
    text: string,
    options: FarsiTtsOptions = {}
  ): AsyncGenerator<KittenUtteranceChunk, void, void> {
    if (!isKittenSupportedLanguage(options.lang, text)) {
      throw new Error(
        'KittenTTS v0.8 only supports English text; Farsi/RTL must remain on Farsi engines.'
      );
    }

    const chunks = chunkKittenText(text, KITTEN_MAX_CHUNK_CHARS);
    if (chunks.length === 0) {
      return;
    }

    const synthGen = this.activeSynthGeneration;
    const controller = new AbortController();
    this.activeAbortController = controller;
    const { signal } = controller;

    const targetSize =
      options.modelSize && isKittenModelSize(options.modelSize)
        ? options.modelSize
        : this.modelSize;

    const ready = await this.init({
      modelSize: targetSize,
      onDownloadProgress: options.onDownloadProgress,
    });
    if (!ready || !this.session) {
      throw new Error(this.cacheInfo.errorMessage || 'KittenTTS failed to initialize');
    }

    if (signal.aborted || this.activeSynthGeneration !== synthGen) {
      return;
    }

    const ort = await this.loadOrtRuntime();
    const voice: KittenVoiceId = isKittenVoice(options.voice)
      ? options.voice
      : this.defaultVoice;
    const speed = Math.max(0.5, Math.min(2.0, options.speed ?? 1.0));

    let nextPromise: Promise<KittenUtteranceChunk | null> | null = this.synthesizeSingleChunk(
      ort,
      chunks[0],
      0,
      chunks.length,
      voice,
      speed,
      synthGen,
      signal
    );

    try {
      for (let i = 0; i < chunks.length; i++) {
        if (signal.aborted || this.activeSynthGeneration !== synthGen) {
          nextPromise = null;
          return;
        }

        const currentPromise = nextPromise;
        nextPromise = null;

        const chunk = currentPromise ? await currentPromise : null;

        if (signal.aborted || this.activeSynthGeneration !== synthGen) {
          return;
        }

        // Start background synthesis for chunk i + 1 BEFORE yielding chunk i
        if (i + 1 < chunks.length && !signal.aborted && this.activeSynthGeneration === synthGen) {
          nextPromise = this.synthesizeSingleChunk(
            ort,
            chunks[i + 1],
            i + 1,
            chunks.length,
            voice,
            speed,
            synthGen,
            signal
          );
          // Prevent unhandled rejection if consumer aborts mid-prefetch
          nextPromise.catch(() => {});
        }

        if (!chunk) {
          continue;
        }

        yield chunk;
      }
    } finally {
      nextPromise = null;
      if (this.activeAbortController === controller) {
        this.activeAbortController = null;
      }
    }
  }

  public async synthesize(text: string, options: FarsiTtsOptions = {}): Promise<SynthesisResult> {
    if (!isKittenSupportedLanguage(options.lang, text)) {
      return {
        success: false,
        wavBlob: new Blob([], { type: 'audio/wav' }),
        durationMs: 0,
        sampleRate: KITTEN_SAMPLE_RATE,
        engineUsed: 'kitten',
        error: 'KittenTTS v0.8 only supports English text; Farsi/RTL must use Farsi engines.',
        errorCategory: 'INFERENCE_FAILED',
      };
    }

    try {
      const pcmChunks: Float32Array[] = [];
      let sampleRate = KITTEN_SAMPLE_RATE;

      for await (const chunk of this.synthesizeUtterances(text, options)) {
        sampleRate = chunk.sampleRate || KITTEN_SAMPLE_RATE;
        pcmChunks.push(chunk.pcm);
      }

      if (pcmChunks.length === 0) {
        return {
          success: false,
          wavBlob: new Blob([], { type: 'audio/wav' }),
          durationMs: 0,
          sampleRate,
          engineUsed: 'kitten',
          error: 'KittenTTS produced empty audio output.',
          errorCategory: 'INFERENCE_FAILED',
        };
      }

      const gapSamples = Math.round(sampleRate * 0.08);
      let totalLength = 0;
      for (let i = 0; i < pcmChunks.length; i++) {
        totalLength += pcmChunks[i].length;
        if (i < pcmChunks.length - 1) totalLength += gapSamples;
      }

      const merged = new Float32Array(totalLength);
      let offset = 0;
      for (let i = 0; i < pcmChunks.length; i++) {
        merged.set(pcmChunks[i], offset);
        offset += pcmChunks[i].length + gapSamples;
      }

      const wavBlob = encodePcmWav(merged, sampleRate);
      const durationMs = Math.round((merged.length / sampleRate) * 1000);

      return {
        success: true,
        wavBlob,
        durationMs,
        sampleRate,
        engineUsed: 'kitten',
      };
    } catch (err) {
      const classified = classifyKittenError(err);
      return {
        success: false,
        wavBlob: new Blob([], { type: 'audio/wav' }),
        durationMs: 0,
        sampleRate: KITTEN_SAMPLE_RATE,
        engineUsed: 'kitten',
        error: classified.message,
        errorCategory: classified.category,
      };
    }
  }

  public async playWavBlob(wavBlob: Blob, options: FarsiTtsOptions = {}): Promise<void> {
    this.stop();
    this.speaking = true;

    try {
      this.activePlaybackHandle = await playAudioBlob(wavBlob, {
        volume: options.volume ?? 1.0,
        onStart: () => {
          options.onStart?.();
        },
        onEnd: () => {
          this.speaking = false;
          this.activePlaybackHandle = null;
          options.onEnd?.();
        },
        onError: (err) => {
          this.speaking = false;
          this.activePlaybackHandle = null;
          options.onError?.(err instanceof Error ? err : new Error(String(err)));
        },
      });
    } catch (err: any) {
      this.speaking = false;
      this.activePlaybackHandle = null;
      options.onError?.(err instanceof Error ? err : new Error(String(err)));
    }
  }

  public async speak(text: string, options: FarsiTtsOptions = {}): Promise<void> {
    this.stop();
    const synthGen = this.activeSynthGeneration;
    this.speaking = true;

    let started = false;
    try {
      for await (const chunk of this.synthesizeUtterances(text, options)) {
        if (this.activeSynthGeneration !== synthGen) {
          return;
        }

        if (!started) {
          started = true;
          options.onStart?.({ durationMs: chunk.durationMs });
        }

        await new Promise<void>((resolve, reject) => {
          if (this.activeSynthGeneration !== synthGen) {
            resolve();
            return;
          }
          playPcmFloat32WebAudio(chunk.pcm, chunk.sampleRate, {
            volume: options.volume ?? 1.0,
            audioContext: this.audioContextOverride ?? undefined,
            onEnd: () => {
              this.activePlaybackHandle = null;
              resolve();
            },
            onError: (err) => {
              this.activePlaybackHandle = null;
              reject(err instanceof Error ? err : new Error(String(err)));
            },
          })
            .then((handle) => {
              if (this.activeSynthGeneration !== synthGen) {
                handle.stop();
                resolve();
              } else {
                this.activePlaybackHandle = handle;
              }
            })
            .catch(reject);
        });
      }

      if (this.activeSynthGeneration === synthGen) {
        this.speaking = false;
        this.activePlaybackHandle = null;
        options.onEnd?.();
      }
    } catch (err: any) {
      if (this.activeSynthGeneration === synthGen) {
        this.speaking = false;
        this.activePlaybackHandle = null;
        options.onError?.(err instanceof Error ? err : new Error(String(err)));
      }
    }
  }

  public abort(): void {
    this.stop();
  }

  public stop(): void {
    this.activeSynthGeneration++;
    this.speaking = false;
    if (this.activeAbortController) {
      try {
        this.activeAbortController.abort();
      } catch {}
      this.activeAbortController = null;
    }
    if (this.activePlaybackHandle) {
      try {
        this.activePlaybackHandle.stop();
      } catch {}
      this.activePlaybackHandle = null;
    }
  }

  /**
   * Releases the ONNX InferenceSession and cached voice embeddings without aborting
   * an in-flight utterance (used during transparent WebGPU -> WASM recovery).
   */
  private async releaseSessionOnly(): Promise<void> {
    const sessionToRelease = this.session;
    this.session = null;
    this.voicesMap = null;
    this.activeSpeedPriors = {};
    this.loadedModelSize = null;
    this.initPromise = null;
    this.isInitialized = false;
    this.activeDevice = 'wasm';

    if (sessionToRelease && typeof sessionToRelease.release === 'function') {
      try {
        await sessionToRelease.release();
      } catch (err) {
        console.warn('[KittenTtsEngine] Error releasing ONNX session:', err);
      }
    }
  }

  /**
   * Explicitly disposes the ONNX InferenceSession and drops cached voice embeddings
   * to free WASM heap memory when switching model sizes or engines.
   */
  public async release(): Promise<void> {
    this.stop();
    await this.releaseSessionOnly();
  }

  public dispose(): void {
    void this.release();
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }
}

export const kittenEngine = new KittenTtsEngine();
