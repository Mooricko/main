/**
 * Kokoro-82M Local Neural TTS Engine Adapter (English, 24 kHz ONNX q8)
 *
 * Uses `kokoro-js` (`onnx-community/Kokoro-82M-v1.0-ONNX`, `dtype: "q8"`, `device: "wasm"`)
 * with locally bundled Transformers.js ORT JSEP WASM binaries under `wasm/transformers/`
 * so both the web app and Manifest V3 Chrome Extension offscreen document run with zero
 * CDN WASM fetches and zero ORT version collision with Piper / tiny-ava.
 *
 * Strict language policy:
 * - Supports English only (`isKokoroSupportedLanguage`).
 * - Farsi / Arabic / RTL text is NEVER processed by Kokoro-82M and stays on existing Farsi engines.
 */

import {
  FarsiTtsOptions,
  KokoroCacheInfo,
  KokoroVoiceId,
  PiperErrorCategory,
  SynthesisResult,
  TtsEngine,
  isKokoroVoice,
} from './types';
import {
  AudioPlaybackHandle,
  encodePcmWav,
  playAudioBlob,
  playPcmFloat32WebAudio,
} from './audioUtils';
import {
  isKokoroSupportedLanguage,
  splitKokoroSentences,
} from './kokoroNormalizer';

export const KOKORO_MODEL_ID = 'onnx-community/Kokoro-82M-v1.0-ONNX';
export const KOKORO_DTYPE = 'q8' as const;
export const KOKORO_SAMPLE_RATE = 24000;
export const TRANSFORMERS_CACHE_NAME = 'transformers-cache';
export const KOKORO_ESTIMATED_SIZE_BYTES = 92 * 1024 * 1024;
export const SAMPLE_KOKORO_TEXT =
  'Kokoro neural speech is active locally at twenty four kilohertz. Ready to focus and read.';

export interface KokoroVoiceMeta {
  id: KokoroVoiceId;
  label: string;
  accent: 'en-US' | 'en-GB';
  gender: 'Female' | 'Male';
  description: string;
}

export const KOKORO_VOICE_CATALOG: readonly KokoroVoiceMeta[] = [
  { id: 'af_heart', label: 'Heart (US)', accent: 'en-US', gender: 'Female', description: 'Warm, balanced flagship voice' },
  { id: 'af_bella', label: 'Bella (US)', accent: 'en-US', gender: 'Female', description: 'Clear, expressive narrator' },
  { id: 'af_nicole', label: 'Nicole (US)', accent: 'en-US', gender: 'Female', description: 'Soft, calm focus voice' },
  { id: 'af_sarah', label: 'Sarah (US)', accent: 'en-US', gender: 'Female', description: 'Crisp documentary tone' },
  { id: 'am_adam', label: 'Adam (US)', accent: 'en-US', gender: 'Male', description: 'Deep, steady reading voice' },
  { id: 'am_michael', label: 'Michael (US)', accent: 'en-US', gender: 'Male', description: 'Natural conversational male' },
  { id: 'bf_emma', label: 'Emma (UK)', accent: 'en-GB', gender: 'Female', description: 'British RP clear narrator' },
  { id: 'bm_george', label: 'George (UK)', accent: 'en-GB', gender: 'Male', description: 'British audiobook narrator' },
];

export interface KokoroUtteranceChunk {
  sentence: string;
  index: number;
  total: number;
  pcm: Float32Array;
  sampleRate: number;
  durationMs: number;
}

export interface KokoroRuntimeModuleLike {
  KokoroTTS: {
    from_pretrained: (
      modelId: string,
      options?: {
        dtype?: 'fp32' | 'fp16' | 'q8' | 'q4' | 'q4f16';
        device?: 'wasm' | 'webgpu' | 'cpu' | null;
        progress_callback?: (event: any) => void;
      }
    ) => Promise<KokoroTtsInstanceLike>;
  };
  env?: {
    allowLocalModels?: boolean;
    useBrowserCache?: boolean;
    wasmPaths?: any;
    backends?: {
      onnx?: {
        wasm?: {
          wasmPaths?: any;
          numThreads?: number;
        };
      };
    };
  };
}

export interface KokoroTtsInstanceLike {
  generate: (
    text: string,
    options?: { voice?: string; speed?: number }
  ) => Promise<{ audio: Float32Array | number[]; sampling_rate?: number }>;
}

/**
 * Peak-normalize audio waveform if peak exceeds 0.99 to prevent Int16 clipping.
 */
export function limitPeak(samples: Float32Array, ceiling: number = 0.99): Float32Array {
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

function classifyKokoroError(err: unknown): { category: PiperErrorCategory; message: string } {
  const raw = err instanceof Error ? err.message : String(err || 'Unknown Kokoro-82M error');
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
      message: `Kokoro-82M model download failed (offline or network unavailable): ${raw}`,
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
      message: `Kokoro-82M ran out of memory while loading q8 weights: ${raw}`,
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
      message: `Kokoro-82M WASM runtime failed to initialize: ${raw}`,
    };
  }

  return {
    category: 'INFERENCE_FAILED',
    message: raw,
  };
}

export class KokoroEngine implements TtsEngine {
  public readonly name = 'Kokoro-82M (ONNX q8 24kHz)';
  public readonly engineType = 'kokoro' as const;

  private defaultVoice: KokoroVoiceId = 'af_heart';
  private ttsInstance: KokoroTtsInstanceLike | null = null;
  private initPromise: Promise<boolean> | null = null;
  private isInitialized: boolean = false;
  private activeDevice: 'wasm' | 'webgpu' = 'wasm';
  private speaking: boolean = false;
  private activePlaybackHandle: AudioPlaybackHandle | null = null;
  private activeAbortController: AbortController | null = null;
  private activeSynthGeneration: number = 0;

  private cacheListeners: Set<(info: KokoroCacheInfo) => void> = new Set();
  private cacheInfo: KokoroCacheInfo = {
    status: 'not_cached',
    modelName: KOKORO_MODEL_ID,
    dtype: KOKORO_DTYPE,
    sizeBytes: 0,
    downloadProgress: 0,
    isOfflineReady: false,
  };

  private kokoroModuleOverride: KokoroRuntimeModuleLike | null = null;
  private cacheStorageOverride: CacheStorage | null = null;
  private audioContextOverride: AudioContext | null = null;
  private webGpuAvailableOverride: boolean | null = null;

  public setTestOverrides(overrides: {
    kokoroModuleOverride?: KokoroRuntimeModuleLike | null;
    cacheStorageOverride?: CacheStorage | null;
    audioContextOverride?: AudioContext | null;
    webGpuAvailableOverride?: boolean | null;
  }): void {
    if ('kokoroModuleOverride' in overrides) {
      this.kokoroModuleOverride = overrides.kokoroModuleOverride ?? null;
    }
    if ('cacheStorageOverride' in overrides) {
      this.cacheStorageOverride = overrides.cacheStorageOverride ?? null;
    }
    if ('audioContextOverride' in overrides) {
      this.audioContextOverride = overrides.audioContextOverride ?? null;
    }
    if ('webGpuAvailableOverride' in overrides) {
      this.webGpuAvailableOverride = overrides.webGpuAvailableOverride ?? null;
    }
  }

  public resetForTesting(): void {
    this.dispose();
    this.defaultVoice = 'af_heart';
    this.activeDevice = 'wasm';
    this.kokoroModuleOverride = null;
    this.cacheStorageOverride = null;
    this.audioContextOverride = null;
    this.webGpuAvailableOverride = null;
    this.cacheListeners.clear();
    this.cacheInfo = {
      status: 'not_cached',
      modelName: KOKORO_MODEL_ID,
      dtype: KOKORO_DTYPE,
      sizeBytes: 0,
      downloadProgress: 0,
      isOfflineReady: false,
    };
  }

  public getActiveDevice(): 'wasm' | 'webgpu' {
    return this.activeDevice;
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

  public getDefaultVoice(): KokoroVoiceId {
    return this.defaultVoice;
  }

  public setDefaultVoice(voice: KokoroVoiceId): void {
    if (isKokoroVoice(voice)) {
      this.defaultVoice = voice;
    }
  }

  public isReady(): boolean {
    return this.isInitialized && this.ttsInstance !== null;
  }

  public resolveTransformersWasmPaths(): string {
    if (typeof chrome !== 'undefined' && chrome.runtime && typeof chrome.runtime.getURL === 'function') {
      return chrome.runtime.getURL('wasm/transformers/');
    }
    return '/wasm/transformers/';
  }

  private resolveCacheStorage(override?: CacheStorage): CacheStorage | null {
    if (override) return override;
    if (this.cacheStorageOverride) return this.cacheStorageOverride;
    if (typeof caches !== 'undefined' && typeof caches.open === 'function') {
      return caches;
    }
    return null;
  }

  private updateCacheInfo(next: KokoroCacheInfo): void {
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
  }): void {
    try {
      if (typeof chrome !== 'undefined' && chrome.runtime?.sendMessage) {
        chrome.runtime.sendMessage(
          {
            target: 'TTS_CLIENT',
            action: 'DOWNLOAD_PROGRESS',
            type: 'DOWNLOAD_PROGRESS',
            engine: 'kokoro',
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
  }): void {
    const done = progress.percent >= 100;
    this.updateCacheInfo({
      status: done ? 'ready' : 'downloading',
      modelName: KOKORO_MODEL_ID,
      dtype: KOKORO_DTYPE,
      sizeBytes: done ? Math.max(progress.totalLoadedBytes, this.cacheInfo.sizeBytes) : this.cacheInfo.sizeBytes,
      loadedBytes: progress.totalLoadedBytes,
      totalBytes: progress.totalExpectedBytes || KOKORO_ESTIMATED_SIZE_BYTES,
      downloadProgress: Math.max(0, Math.min(100, Math.round(progress.percent))),
      statusDetail: done ? 'Kokoro-82M cached and ready offline' : `Downloading ${progress.file}...`,
      lastUpdated: Date.now(),
      isOfflineReady: done ? true : this.cacheInfo.isOfflineReady,
    });
  }

  public subscribeCache(cb: (info: KokoroCacheInfo) => void): () => void {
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

  public async checkCache(cacheStorage?: CacheStorage): Promise<KokoroCacheInfo> {
    if (this.cacheInfo.status === 'downloading') {
      return this.cacheInfo;
    }

    const storage = this.resolveCacheStorage(cacheStorage);
    if (!storage) {
      return this.cacheInfo;
    }

    try {
      const cache = await storage.open(TRANSFORMERS_CACHE_NAME);
      const requests = await cache.keys();
      const needle = KOKORO_MODEL_ID.toLowerCase();
      const matching = requests.filter((req) => req.url.toLowerCase().includes(needle));

      if (matching.length === 0) {
        const next: KokoroCacheInfo = {
          status: 'not_cached',
          modelName: KOKORO_MODEL_ID,
          dtype: KOKORO_DTYPE,
          sizeBytes: 0,
          downloadProgress: 0,
          isOfflineReady: false,
        };
        this.updateCacheInfo(next);
        return next;
      }

      let totalBytes = 0;
      let hasOnnxWeights = false;

      for (const req of matching) {
        const urlLower = req.url.toLowerCase();
        if (urlLower.includes('.onnx')) {
          hasOnnxWeights = true;
        }
        try {
          const resp = await cache.match(req);
          if (resp) {
            const cl = Number(resp.headers?.get?.('content-length') || '0');
            if (Number.isFinite(cl) && cl > 0) {
              totalBytes += cl;
            } else if (typeof resp.clone === 'function') {
              const buf = await resp.clone().arrayBuffer();
              totalBytes += buf.byteLength;
            }
          }
        } catch {}
      }

      const isReady = hasOnnxWeights && totalBytes > 0;
      const next: KokoroCacheInfo = {
        status: isReady ? 'ready' : 'not_cached',
        modelName: KOKORO_MODEL_ID,
        dtype: KOKORO_DTYPE,
        sizeBytes: totalBytes,
        loadedBytes: totalBytes,
        totalBytes: totalBytes || KOKORO_ESTIMATED_SIZE_BYTES,
        downloadProgress: isReady ? 100 : 0,
        lastUpdated: Date.now(),
        isOfflineReady: isReady,
      };
      this.updateCacheInfo(next);
      return next;
    } catch {
      return this.cacheInfo;
    }
  }

  public async clearCache(cacheStorage?: CacheStorage): Promise<void> {
    this.dispose();

    const storage = this.resolveCacheStorage(cacheStorage);
    if (storage) {
      try {
        const cache = await storage.open(TRANSFORMERS_CACHE_NAME);
        const requests = await cache.keys();
        const needle = KOKORO_MODEL_ID.toLowerCase();
        await Promise.all(
          requests
            .filter((req) => req.url.toLowerCase().includes(needle))
            .map((req) => cache.delete(req))
        );
      } catch (err) {
        console.warn('[KokoroEngine] Failed to clear transformers-cache entries:', err);
      }
    }

    this.updateCacheInfo({
      status: 'not_cached',
      modelName: KOKORO_MODEL_ID,
      dtype: KOKORO_DTYPE,
      sizeBytes: 0,
      loadedBytes: 0,
      totalBytes: 0,
      downloadProgress: 0,
      isOfflineReady: false,
    });
  }

  private async loadKokoroModule(): Promise<KokoroRuntimeModuleLike> {
    if (this.kokoroModuleOverride) {
      return this.kokoroModuleOverride;
    }
    const mod = (await import('kokoro-js')) as unknown as KokoroRuntimeModuleLike;
    return mod;
  }

  private configureEnvironment(mod: KokoroRuntimeModuleLike): void {
    const wasmPaths = this.resolveTransformersWasmPaths();
    if (mod.env) {
      try {
        mod.env.allowLocalModels = false;
      } catch {}
      try {
        mod.env.useBrowserCache = true;
      } catch {}
      try {
        mod.env.wasmPaths = wasmPaths;
      } catch {}
      if (mod.env.backends?.onnx?.wasm) {
        mod.env.backends.onnx.wasm.wasmPaths = wasmPaths;
        const canUseThreads =
          typeof SharedArrayBuffer !== 'undefined' &&
          Boolean((globalThis as any).crossOriginIsolated);
        if (!canUseThreads) {
          mod.env.backends.onnx.wasm.numThreads = 1;
        }
      }
    }
  }

  public async initialize(): Promise<void> {
    const ok = await this.init();
    if (!ok) {
      throw new Error(this.cacheInfo.errorMessage || 'Failed to initialize Kokoro-82M engine');
    }
  }

  public async init(options?: {
    onDownloadProgress?: FarsiTtsOptions['onDownloadProgress'];
    forceReload?: boolean;
    preferWebGpu?: boolean;
  }): Promise<boolean> {
    if (this.isInitialized && this.ttsInstance && !options?.forceReload) {
      return true;
    }

    if (this.initPromise && !options?.forceReload) {
      return this.initPromise;
    }

    const promise = (async (): Promise<boolean> => {
      try {
        const mod = await this.loadKokoroModule();
        this.configureEnvironment(mod);

        const fileProgress = new Map<string, { loaded: number; total: number }>();
        let maxPercent = 0;

        this.updateCacheInfo({
          ...this.cacheInfo,
          status: 'downloading',
          downloadProgress: 0,
          statusDetail: 'Preparing Kokoro-82M (q8)...',
          errorMessage: undefined,
          errorCategory: undefined,
        });

        const handleProgress = (event: any) => {
          if (!event || typeof event !== 'object') return;
          const file = String(event.file || event.name || 'kokoro-model');
          const loaded = typeof event.loaded === 'number' && Number.isFinite(event.loaded) ? event.loaded : 0;
          const total = typeof event.total === 'number' && Number.isFinite(event.total) ? event.total : 0;

          if (loaded > 0 || total > 0) {
            const prev = fileProgress.get(file) || { loaded: 0, total: 0 };
            fileProgress.set(file, {
              loaded: Math.max(prev.loaded, loaded),
              total: Math.max(prev.total, total, loaded),
            });
          }

          let sumLoaded = 0;
          let sumTotal = 0;
          fileProgress.forEach((entry) => {
            sumLoaded += entry.loaded;
            sumTotal += entry.total;
          });

          const expectedTotal = Math.max(sumTotal, KOKORO_ESTIMATED_SIZE_BYTES);
          let pct = 0;
          if (event.status === 'ready') {
            pct = 100;
          } else if (sumTotal > 0) {
            pct = Math.min(99, Math.round((sumLoaded / expectedTotal) * 100));
          } else if (typeof event.progress === 'number' && Number.isFinite(event.progress)) {
            pct = Math.min(99, Math.round(event.progress));
          }

          if (pct > maxPercent) {
            maxPercent = pct;
          }

          const payload = {
            file,
            fileLoadedBytes: loaded,
            fileTotalBytes: total,
            totalLoadedBytes: sumLoaded,
            totalExpectedBytes: expectedTotal,
            percent: maxPercent,
            cached: event.status === 'done' && loaded === 0,
          };

          this.updateCacheInfo({
            status: maxPercent >= 100 ? 'ready' : 'downloading',
            modelName: KOKORO_MODEL_ID,
            dtype: KOKORO_DTYPE,
            sizeBytes: sumLoaded || this.cacheInfo.sizeBytes,
            loadedBytes: sumLoaded,
            totalBytes: expectedTotal,
            downloadProgress: maxPercent,
            statusDetail: `Downloading ${file} (${maxPercent}%)`,
            lastUpdated: Date.now(),
            isOfflineReady: maxPercent >= 100,
          });

          options?.onDownloadProgress?.(payload);
          this.broadcastDownloadProgress(payload);
        };

        let tts: KokoroTtsInstanceLike | null = null;
        let selectedDevice: 'wasm' | 'webgpu' = 'wasm';

        if (options?.preferWebGpu && (await this.detectWebGpuSupport())) {
          try {
            tts = await mod.KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
              dtype: 'fp32',
              device: 'webgpu',
              progress_callback: handleProgress,
            });
            selectedDevice = 'webgpu';
          } catch (webGpuErr) {
            console.warn('[KokoroEngine] WebGPU initialization failed, falling back to WASM q8:', webGpuErr);
            tts = null;
          }
        }

        if (!tts) {
          tts = await mod.KokoroTTS.from_pretrained(KOKORO_MODEL_ID, {
            dtype: KOKORO_DTYPE,
            device: 'wasm',
            progress_callback: handleProgress,
          });
          selectedDevice = 'wasm';
        }

        this.ttsInstance = tts;
        this.activeDevice = selectedDevice;
        this.isInitialized = true;

        const postCache = await this.checkCache();
        if (!postCache.isOfflineReady) {
          this.updateCacheInfo({
            status: 'ready',
            modelName: KOKORO_MODEL_ID,
            dtype: KOKORO_DTYPE,
            sizeBytes: Math.max(this.cacheInfo.loadedBytes || 0, KOKORO_ESTIMATED_SIZE_BYTES),
            loadedBytes: Math.max(this.cacheInfo.loadedBytes || 0, KOKORO_ESTIMATED_SIZE_BYTES),
            totalBytes: Math.max(this.cacheInfo.totalBytes || 0, KOKORO_ESTIMATED_SIZE_BYTES),
            downloadProgress: 100,
            statusDetail: 'Kokoro-82M ready offline',
            lastUpdated: Date.now(),
            isOfflineReady: true,
          });
        }

        this.broadcastDownloadProgress({
          file: 'model_quantized.onnx',
          fileLoadedBytes: this.cacheInfo.sizeBytes,
          fileTotalBytes: this.cacheInfo.sizeBytes,
          totalLoadedBytes: this.cacheInfo.sizeBytes,
          totalExpectedBytes: this.cacheInfo.sizeBytes,
          percent: 100,
          cached: false,
        });

        return true;
      } catch (err) {
        const classified = classifyKokoroError(err);
        this.isInitialized = false;
        this.ttsInstance = null;
        this.updateCacheInfo({
          ...this.cacheInfo,
          status: 'error',
          errorMessage: classified.message,
          errorCategory: classified.category,
          isOfflineReady: false,
        });
        console.warn('[KokoroEngine] Init failed:', classified.message);
        return false;
      } finally {
        this.initPromise = null;
      }
    })();

    this.initPromise = promise;
    return promise;
  }

  /**
   * Synthesizes a single normalized sentence into a peak-limited 24 kHz mono chunk.
   */
  private async synthesizeSingleSentence(
    tts: KokoroTtsInstanceLike,
    sentence: string,
    index: number,
    total: number,
    voice: KokoroVoiceId,
    speed: number,
    synthGen: number,
    signal: AbortSignal
  ): Promise<KokoroUtteranceChunk | null> {
    if (signal.aborted || this.activeSynthGeneration !== synthGen) {
      return null;
    }

    const rawAudio = await tts.generate(sentence, { voice, speed });

    if (signal.aborted || this.activeSynthGeneration !== synthGen) {
      return null;
    }

    const sampleRate = rawAudio?.sampling_rate || KOKORO_SAMPLE_RATE;
    const rawData = rawAudio?.audio;
    if (!rawData || rawData.length === 0) {
      return null;
    }

    const floatSamples =
      rawData instanceof Float32Array ? rawData : Float32Array.from(rawData);
    const normalizedPcm = limitPeak(floatSamples, 0.99);
    const durationMs = Math.round((normalizedPcm.length / sampleRate) * 1000);

    return {
      sentence,
      index,
      total,
      pcm: normalizedPcm,
      sampleRate,
      durationMs,
    };
  }

  /**
   * Pipelined chunked/sentence-level async generator.
   * Starts synthesizing sentence `i + 1` in the background immediately before yielding
   * sentence `i`, so playback begins on sentence 1 while subsequent sentences synthesize
   * concurrently. Calling `stop()` / `abort()` immediately cancels queued sentences and
   * releases any prefetched PCM buffers.
   */
  public async *synthesizeUtterances(
    text: string,
    options: FarsiTtsOptions = {}
  ): AsyncGenerator<KokoroUtteranceChunk, void, void> {
    if (!isKokoroSupportedLanguage(options.lang, text)) {
      throw new Error('Kokoro-82M only supports English text; Farsi/RTL must remain on Farsi engines.');
    }

    const sentences = splitKokoroSentences(text);
    if (sentences.length === 0) {
      return;
    }

    const synthGen = this.activeSynthGeneration;
    const controller = new AbortController();
    this.activeAbortController = controller;
    const { signal } = controller;

    const ready = await this.init({ onDownloadProgress: options.onDownloadProgress });
    if (!ready || !this.ttsInstance) {
      throw new Error(this.cacheInfo.errorMessage || 'Kokoro-82M failed to initialize');
    }

    if (signal.aborted || this.activeSynthGeneration !== synthGen) {
      return;
    }

    const tts = this.ttsInstance;
    const voice: KokoroVoiceId = isKokoroVoice(options.voice)
      ? options.voice
      : this.defaultVoice;
    const speed = Math.max(0.5, Math.min(2.0, options.speed ?? 1.0));

    let nextPromise: Promise<KokoroUtteranceChunk | null> | null = this.synthesizeSingleSentence(
      tts,
      sentences[0],
      0,
      sentences.length,
      voice,
      speed,
      synthGen,
      signal
    );

    try {
      for (let i = 0; i < sentences.length; i++) {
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

        // Kick off background synthesis for sentence i + 1 BEFORE yielding sentence i
        // so playback of sentence i overlaps with synthesis of sentence i + 1.
        if (i + 1 < sentences.length && !signal.aborted && this.activeSynthGeneration === synthGen) {
          nextPromise = this.synthesizeSingleSentence(
            tts,
            sentences[i + 1],
            i + 1,
            sentences.length,
            voice,
            speed,
            synthGen,
            signal
          );
          // Prevent unhandled rejection if consumer aborts while prefetch is in flight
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
    if (!isKokoroSupportedLanguage(options.lang, text)) {
      return {
        success: false,
        wavBlob: new Blob([], { type: 'audio/wav' }),
        durationMs: 0,
        sampleRate: KOKORO_SAMPLE_RATE,
        engineUsed: 'kokoro',
        error: 'Kokoro-82M only supports English text; Farsi/RTL must use Farsi engines.',
        errorCategory: 'INFERENCE_FAILED',
      };
    }

    try {
      const chunks: Float32Array[] = [];
      let sampleRate = KOKORO_SAMPLE_RATE;

      for await (const chunk of this.synthesizeUtterances(text, options)) {
        sampleRate = chunk.sampleRate || KOKORO_SAMPLE_RATE;
        chunks.push(chunk.pcm);
      }

      if (chunks.length === 0) {
        return {
          success: false,
          wavBlob: new Blob([], { type: 'audio/wav' }),
          durationMs: 0,
          sampleRate,
          engineUsed: 'kokoro',
          error: 'Kokoro-82M produced empty audio output.',
          errorCategory: 'INFERENCE_FAILED',
        };
      }

      const gapSamples = Math.round(sampleRate * 0.08);
      let totalLength = 0;
      for (let i = 0; i < chunks.length; i++) {
        totalLength += chunks[i].length;
        if (i < chunks.length - 1) totalLength += gapSamples;
      }

      const merged = new Float32Array(totalLength);
      let offset = 0;
      for (let i = 0; i < chunks.length; i++) {
        merged.set(chunks[i], offset);
        offset += chunks[i].length + gapSamples;
      }

      const wavBlob = encodePcmWav(merged, sampleRate);
      const durationMs = Math.round((merged.length / sampleRate) * 1000);

      return {
        success: true,
        wavBlob,
        durationMs,
        sampleRate,
        engineUsed: 'kokoro',
      };
    } catch (err) {
      const classified = classifyKokoroError(err);
      return {
        success: false,
        wavBlob: new Blob([], { type: 'audio/wav' }),
        durationMs: 0,
        sampleRate: KOKORO_SAMPLE_RATE,
        engineUsed: 'kokoro',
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

  public dispose(): void {
    this.stop();
    this.ttsInstance = null;
    this.initPromise = null;
    this.isInitialized = false;
    this.activeDevice = 'wasm';
  }

  public isSpeaking(): boolean {
    return this.speaking;
  }
}

export const kokoroEngine = new KokoroEngine();
