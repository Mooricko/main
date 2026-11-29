/**
 * Types and interfaces for Multi-Engine Offline Text-To-Speech
 * (eSpeak NG WASM, Piper ONNX, tiny-ava v2 ONNX, Kokoro-82M ONNX q8, Custom BYO)
 */

export type FarsiTtsEngineType = 'espeak' | 'piper' | 'tiny-ava' | 'custom';
export type LocalTtsEngineType = FarsiTtsEngineType | 'kokoro' | 'kitten';

export const FARSI_TTS_ENGINES: readonly FarsiTtsEngineType[] = [
  'espeak',
  'piper',
  'tiny-ava',
  'custom',
];

export const LOCAL_TTS_ENGINES: readonly LocalTtsEngineType[] = [
  ...FARSI_TTS_ENGINES,
  'kokoro',
  'kitten',
];

export type TinyAvaVoiceId = 'parisa' | 'mana' | 'maya';

export const TINY_AVA_VOICES: readonly TinyAvaVoiceId[] = ['parisa', 'mana', 'maya'];

export type KokoroVoiceId =
  | 'af_heart'
  | 'af_bella'
  | 'af_nicole'
  | 'af_sarah'
  | 'am_adam'
  | 'am_michael'
  | 'bf_emma'
  | 'bm_george';

export const KOKORO_VOICES: readonly KokoroVoiceId[] = [
  'af_heart',
  'af_bella',
  'af_nicole',
  'af_sarah',
  'am_adam',
  'am_michael',
  'bf_emma',
  'bm_george',
];

export type KittenVoiceId =
  | 'Bella'
  | 'Jasper'
  | 'Luna'
  | 'Bruno'
  | 'Rosie'
  | 'Hugo'
  | 'Kiki'
  | 'Leo';

export const KITTEN_VOICES: readonly KittenVoiceId[] = [
  'Bella',
  'Jasper',
  'Luna',
  'Bruno',
  'Rosie',
  'Hugo',
  'Kiki',
  'Leo',
];

export type KittenModelSize = 'nano-int8' | 'nano-fp32' | 'micro' | 'mini';

export const KITTEN_MODEL_SIZES: readonly KittenModelSize[] = [
  'nano-int8',
  'nano-fp32',
  'micro',
  'mini',
];

export function isTinyAvaVoice(value: unknown): value is TinyAvaVoiceId {
  return typeof value === 'string' && (TINY_AVA_VOICES as readonly string[]).includes(value);
}

export function isKokoroVoice(value: unknown): value is KokoroVoiceId {
  return typeof value === 'string' && (KOKORO_VOICES as readonly string[]).includes(value);
}

export function isKittenVoice(value: unknown): value is KittenVoiceId {
  return typeof value === 'string' && (KITTEN_VOICES as readonly string[]).includes(value);
}

export function isKittenModelSize(value: unknown): value is KittenModelSize {
  return typeof value === 'string' && (KITTEN_MODEL_SIZES as readonly string[]).includes(value);
}

export function isFarsiTtsEngine(value: unknown): value is FarsiTtsEngineType {
  return typeof value === 'string' && (FARSI_TTS_ENGINES as readonly string[]).includes(value);
}

export function isLocalTtsEngine(value: unknown): value is LocalTtsEngineType {
  return typeof value === 'string' && (LOCAL_TTS_ENGINES as readonly string[]).includes(value);
}

/**
 * User-supplied (bring-your-own) TTS endpoint configuration.
 * Targets any OpenAI-compatible `POST {baseUrl}/audio/speech` API
 * (OpenAI, Kokoro-FastAPI, openedai-speech, LocalAI, Azure/OpenRouter proxies, ...).
 */
export interface CustomTtsConfig {
  baseUrl: string; // e.g. https://api.openai.com/v1
  apiKey: string; // sent as `Authorization: Bearer <key>`; never logged
  model: string; // e.g. tts-1, gpt-4o-mini-tts
  voice: string; // provider voice id, e.g. alloy
  format: 'wav' | 'mp3'; // response_format requested from the provider
}

export type CustomTtsErrorCategory =
  | 'NOT_CONFIGURED'
  | 'INVALID_CONFIG'
  | 'AUTH_FAILED'
  | 'RATE_LIMITED'
  | 'HTTP_ERROR'
  | 'NETWORK_ERROR'
  | 'TIMEOUT'
  | 'EMPTY_AUDIO';

export type TtsLifecycleState =
  | 'IDLE'
  | 'STARTED'
  | 'SYNTHESIZING'
  | 'PLAYING'
  | 'ENDED'
  | 'STOPPED'
  | 'ERROR';

export type PiperErrorCategory =
  | 'DOWNLOAD_FAILED'
  | 'PARSE_FAILED'
  | 'STORAGE_FAILED'
  | 'INIT_FAILED'
  | 'INFERENCE_FAILED';

export interface FarsiTtsOptions {
  engine?: LocalTtsEngineType;
  voice?: TinyAvaVoiceId | KokoroVoiceId | KittenVoiceId; // tiny-ava, kokoro-82m, or kitten-tts voice
  modelSize?: KittenModelSize; // KittenTTS v0.8 model variant ('micro' default)
  lang?: string; // BCP-47 hint (e.g. 'en-US', 'fa-IR') for language-gated routing
  speed?: number; // 0.5 to 2.0 (default 1.0)
  pitch?: number; // 0.6 to 1.4 (default 1.0)
  volume?: number; // 0.0 to 1.0 (default 1.0)
  allowFallback?: boolean; // whether to invoke fallback on failure (default true)
  playbackId?: number; // internal utterance id to prevent stale event collisions
  onStart?: (info?: { durationMs?: number }) => void;
  onEnd?: () => void;
  onError?: (err: Error) => void;
  onFallback?: (reason: string) => void;
  onDownloadProgress?: (progress: {
    file: string;
    fileLoadedBytes: number;
    fileTotalBytes: number;
    totalLoadedBytes: number;
    totalExpectedBytes: number;
    percent: number;
    cached: boolean;
  }) => void;
}

export type PiperModelStatus = 'not_cached' | 'downloading' | 'ready' | 'error';

export interface PiperCacheInfo {
  status: PiperModelStatus;
  modelName: string;
  sizeBytes: number;
  downloadProgress: number; // 0 to 100
  lastUpdated?: number;
  errorMessage?: string;
  errorCategory?: PiperErrorCategory;
  cacheVersion?: string;
  isOfflineReady: boolean;
}

export interface TinyAvaCacheInfo {
  status: PiperModelStatus;
  modelName: string;
  sizeBytes: number;
  downloadProgress: number; // 0 to 100
  loadedBytes?: number;
  totalBytes?: number;
  cachedVoices?: TinyAvaVoiceId[];
  statusDetail?: string;
  lastUpdated?: number;
  errorMessage?: string;
  errorCategory?: PiperErrorCategory;
  cacheVersion?: string;
  isOfflineReady: boolean;
}

export interface KokoroCacheInfo {
  status: PiperModelStatus;
  modelName: string;
  dtype: 'q8';
  sizeBytes: number;
  downloadProgress: number; // 0 to 100
  loadedBytes?: number;
  totalBytes?: number;
  statusDetail?: string;
  lastUpdated?: number;
  errorMessage?: string;
  errorCategory?: PiperErrorCategory;
  isOfflineReady: boolean;
}

export interface KittenCacheInfo {
  status: PiperModelStatus;
  modelSize: KittenModelSize;
  modelName: string;
  quantization: 'int8' | 'fp32';
  activeDevice?: 'wasm' | 'webgpu';
  sizeBytes: number;
  downloadProgress: number; // 0 to 100
  loadedBytes?: number;
  totalBytes?: number;
  cachedModels?: KittenModelSize[];
  statusDetail?: string;
  lastUpdated?: number;
  errorMessage?: string;
  errorCategory?: PiperErrorCategory;
  isOfflineReady: boolean;
}

export interface FarsiTtsStatusNotice {
  id: number;
  severity: 'info' | 'warning' | 'error';
  message: string;
  requestedEngine: LocalTtsEngineType;
  fallbackEngine?: LocalTtsEngineType | 'system';
  reason?: string;
  timestamp: number;
}

export interface SynthesisResult {
  success: boolean;
  wavBlob: Blob;
  audioBuffer?: AudioBuffer;
  durationMs: number;
  sampleRate: number;
  engineUsed: LocalTtsEngineType;
  fallbackTriggered?: boolean;
  fallbackReason?: string;
  error?: string;
  errorCategory?: PiperErrorCategory | CustomTtsErrorCategory;
}

export type TtsResult = SynthesisResult;

export interface PiperDirectResult {
  success: boolean;
  engineUsed: 'piper';
  wavBlob?: Blob;
  durationMs?: number;
  sampleRate?: number;
  error?: string;
  errorCategory?: PiperErrorCategory;
}

/**
 * Standard TTS Engine interface
 */
export interface TtsEngine {
  readonly name: string;
  readonly engineType: LocalTtsEngineType;
  initialize(): Promise<void>;
  init(): Promise<boolean>; // alias for initialize
  synthesize(text: string, options?: FarsiTtsOptions): Promise<SynthesisResult>;
  speak(text: string, options?: FarsiTtsOptions): Promise<void>;
  stop(): void;
  abort?(): void;
  release?(): Promise<void>;
  dispose(): void;
  isSpeaking(): boolean;
}

export type TtsEngineInterface = TtsEngine;

/**
 * Real eSpeak NG Farsi interface separating G2P phonemization from speech synthesis
 */
export interface FarsiEspeak {
  phonemize(text: string): Promise<string>;
  synthesize(text: string, options?: FarsiTtsOptions): Promise<SynthesisResult>;
}

/**
 * Standardized Unified Extension Message Types
 * Canonical message identifier for status is 'GET_STATUS' (with legacy fallback support)
 */
export type TtsActionType =
  | 'SPEAK'
  | 'STOP'
  | 'GET_STATUS'
  | 'SET_ENGINE'
  | 'STATUS_CHANGED'
  | 'DOWNLOAD_PROGRESS'
  | 'DOWNLOAD_PIPER'
  | 'CLEAR_PIPER_CACHE'
  | 'PRECACHE_TINY_AVA'
  | 'CLEAR_TINY_AVA_CACHE'
  | 'PRECACHE_KOKORO'
  | 'CLEAR_KOKORO_CACHE'
  | 'PRECACHE_KITTEN'
  | 'CLEAR_KITTEN_CACHE'
  | 'RELEASE_KITTEN'
  | 'CUSTOM_CONFIG_CHANGED';

export interface TtsMessageBase {
  type?: TtsActionType | string;
  action?: TtsActionType | string;
  target?: string;
}

export interface TtsSpeakMessage extends TtsMessageBase {
  type?: 'SPEAK';
  action?: 'SPEAK';
  text: string;
  engine?: LocalTtsEngineType;
  voice?: TinyAvaVoiceId | KokoroVoiceId | KittenVoiceId;
  modelSize?: KittenModelSize;
  lang?: string;
  speed?: number;
  pitch?: number;
  volume?: number;
  allowFallback?: boolean;
  playbackId?: number;
}

export interface TtsStopMessage extends TtsMessageBase {
  type?: 'STOP';
  action?: 'STOP';
  playbackId?: number;
}

export interface TtsGetStatusMessage extends TtsMessageBase {
  type?: 'GET_STATUS';
  action?: 'GET_STATUS';
}

export interface TtsSetEngineMessage extends TtsMessageBase {
  type?: 'SET_ENGINE';
  action?: 'SET_ENGINE';
  engine: FarsiTtsEngineType;
}

export interface TtsStatusChangedMessage extends TtsMessageBase {
  type?: 'STATUS_CHANGED';
  action?: 'STATUS_CHANGED';
  state: TtsLifecycleState;
  playbackId?: number;
  engineUsed?: LocalTtsEngineType;
  durationMs?: number;
  error?: string;
}

export type TtsMessage =
  | TtsSpeakMessage
  | TtsStopMessage
  | TtsGetStatusMessage
  | TtsSetEngineMessage
  | TtsStatusChangedMessage;

export interface OffscreenTtsMessage extends TtsMessageBase {
  action?: TtsActionType | string;
  text?: string;
  engine?: LocalTtsEngineType;
  voice?: TinyAvaVoiceId | KokoroVoiceId | KittenVoiceId;
  modelSize?: KittenModelSize;
  lang?: string;
  speed?: number;
  pitch?: number;
  volume?: number;
  allowFallback?: boolean;
  playbackId?: number;
}

export interface OffscreenTtsResponse {
  success: boolean;
  engineUsed?: LocalTtsEngineType;
  durationMs?: number;
  error?: string;
  fallbackTriggered?: boolean;
  fallbackReason?: string;
  status?: {
    isSpeaking: boolean;
    state?: TtsLifecycleState;
    activeEngine: FarsiTtsEngineType;
    offscreenReady: boolean;
    piperCache?: PiperCacheInfo;
    tinyAvaCache?: TinyAvaCacheInfo;
    kokoroCache?: KokoroCacheInfo;
    kittenCache?: KittenCacheInfo;
  };
}
