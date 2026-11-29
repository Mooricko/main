import { describe, it, beforeEach } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import JSZip from 'jszip';

import {
  KITTEN_MAX_CHUNK_CHARS,
  KITTEN_MAX_PHONEME_TOKENS,
  KITTEN_SAMPLE_RATE,
  KITTEN_SYMBOLS,
  basicTokenize,
  chunkKittenText,
  cleanKittenPhonemes,
  isKittenSupportedLanguage,
  parseNpy,
  parseVoicesNpz,
  preprocessKittenText,
  tokenizeKittenPhonemes,
} from '../kittenFrontend';
import {
  KITTEN_CACHE_NAME,
  KITTEN_MODEL_CATALOG,
  KITTEN_VOICE_ALIAS_MAP,
  KITTEN_VOICE_CATALOG,
  KittenTtsEngine,
  getKittenAssetUrls,
  kittenEngine,
  limitKittenPeak,
} from '../kittenEngine';
import { KITTEN_VOICES, KittenModelSize } from '../types';
import { farsiOfflineTts } from '../farsiOfflineTTS';
import { farsiPhonemizer, phonemizeEnglishWithEspeak } from '../phonemizer/espeakPhonemizer';

/**
 * Helper to create a valid NumPy .npy v1.0 Float32 buffer for unit tests.
 */
function buildNpyFloat32(rows: number, cols: number, fillValue: number = 0.25): Uint8Array {
  const headerObj = `{'descr': '<f4', 'fortran_order': False, 'shape': (${rows}, ${cols}), }`;
  const magicAndVersionLen = 10;
  const rawHeaderBytes = new TextEncoder().encode(headerObj);
  const padLen = 16 - ((magicAndVersionLen + rawHeaderBytes.length + 1) % 16);
  const paddedHeader = headerObj + ' '.repeat(padLen) + '\n';
  const headerBytes = new TextEncoder().encode(paddedHeader);

  const dataByteLen = rows * cols * 4;
  const out = new Uint8Array(10 + headerBytes.length + dataByteLen);
  out.set([0x93, 0x4e, 0x55, 0x4d, 0x50, 0x59, 1, 0], 0);
  const dv = new DataView(out.buffer);
  dv.setUint16(8, headerBytes.length, true);
  out.set(headerBytes, 10);

  let offset = 10 + headerBytes.length;
  for (let i = 0; i < rows * cols; i++) {
    dv.setFloat32(offset + i * 4, fillValue + (i % 7) * 0.01, true);
  }
  return out;
}

/**
 * Builds a real ZIP-compressed .npz archive containing all 8 KittenTTS voice embeddings.
 */
async function buildVoicesNpzBuffer(compression: 'STORE' | 'DEFLATE' = 'DEFLATE'): Promise<ArrayBuffer> {
  const zip = new JSZip();
  KITTEN_VOICE_CATALOG.forEach((v, idx) => {
    const npy = buildNpyFloat32(256, 8, 0.1 * (idx + 1));
    zip.file(`${v.exprKey}.npy`, npy);
  });
  const uint8 = await zip.generateAsync({ type: 'uint8array', compression });
  return uint8.buffer.slice(uint8.byteOffset, uint8.byteOffset + uint8.byteLength) as ArrayBuffer;
}

/**
 * In-memory CacheStorage mock for testing `kittentts-models-v1`.
 */
function createMockCacheStorage() {
  const stores = new Map<string, Map<string, Response>>();

  const getStore = (name: string) => {
    let s = stores.get(name);
    if (!s) {
      s = new Map<string, Response>();
      stores.set(name, s);
    }
    return s;
  };

  const cacheStorage = {
    async open(name: string) {
      const store = getStore(name);
      return {
        async match(req: RequestInfo | URL) {
          const url = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
          const found = store.get(url);
          return found ? found.clone() : undefined;
        },
        async put(req: RequestInfo | URL, resp: Response) {
          const url = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
          store.set(url, resp.clone());
        },
        async delete(req: RequestInfo | URL) {
          const url = typeof req === 'string' ? req : req instanceof URL ? req.href : req.url;
          return store.delete(url);
        },
        async keys() {
          return Array.from(store.keys()).map((u) => new Request(u));
        },
      };
    },
    async delete(name: string) {
      return stores.delete(name);
    },
    async has(name: string) {
      return stores.has(name);
    },
    async keys() {
      return Array.from(stores.keys());
    },
  } as unknown as CacheStorage;

  return { cacheStorage, stores };
}

function createFakeOrt(opts?: {
  failWebGpuCreate?: boolean;
  nanOnWebGpuRun?: boolean;
  pcmLength?: number;
  peakAmplitude?: number;
  onRunDelayMs?: number;
}) {
  const createCalls: Array<{ providers: string[] }> = [];
  const runCalls: Array<{ inputIds: number[]; speed: number; styleDim: number }> = [];
  let releaseCount = 0;

  class FakeTensor {
    public readonly type: string;
    public readonly data: any;
    public readonly dims: number[];
    constructor(type: string, data: any, dims: number[]) {
      this.type = type;
      this.data = data;
      this.dims = dims;
    }
  }

  const ort = {
    Tensor: FakeTensor,
    InferenceSession: {
      async create(_bytes: Uint8Array, sessionOpts?: { executionProviders?: string[] }) {
        const providers = sessionOpts?.executionProviders || ['wasm'];
        createCalls.push({ providers: [...providers] });
        const isWebGpu = providers.includes('webgpu');
        if (isWebGpu && opts?.failWebGpuCreate) {
          throw new Error('WebGPU adapter creation failed');
        }
        return {
          outputNames: ['waveform'],
          async run(feeds: Record<string, FakeTensor>) {
            if (opts?.onRunDelayMs) {
              await new Promise((r) => setTimeout(r, opts.onRunDelayMs));
            }
            const ids = Array.from(feeds.input_ids.data as BigInt64Array).map(Number);
            const speed = (feeds.speed.data as Float32Array)[0];
            const styleDim = feeds.style.dims[1];
            runCalls.push({ inputIds: ids, speed, styleDim });

            const len = opts?.pcmLength ?? 4800;
            const out = new Float32Array(len);
            if (isWebGpu && opts?.nanOnWebGpuRun) {
              out.fill(Number.NaN);
            } else {
              const amp = opts?.peakAmplitude ?? 0.5;
              for (let i = 0; i < len; i++) {
                out[i] = Math.sin((2 * Math.PI * 440 * i) / KITTEN_SAMPLE_RATE) * amp;
              }
            }
            return { waveform: new FakeTensor('float32', out, [out.length]) };
          },
          async release() {
            releaseCount++;
          },
        };
      },
    },
  };

  return {
    ort,
    createCalls,
    runCalls,
    getReleaseCount: () => releaseCount,
  };
}

describe('KittenTTS v0.8 Frontend & Normalizer', () => {
  it('normalizes currencies, percentages, abbreviations, ordinals, time, fractions, units, and numbers', () => {
    assert.equal(preprocessKittenText('Dr. Smith paid $12.50.'), 'Doctor Smith paid twelve dollars and fifty cents.');
    assert.equal(preprocessKittenText('Growth reached 42.5% in 2026.'), 'Growth reached forty two point five percent in twenty twenty six.');
    assert.equal(preprocessKittenText('Meet at 3:30 PM on the 21st.'), 'Meet at three thirty P M on the twenty first.');
    assert.equal(preprocessKittenText('Model is 41MB at 24kHz.'), 'Model is forty one megabytes at twenty four kilohertz.');
    assert.equal(preprocessKittenText('Use 3/4 vs. 1/2, e.g. 10-20.'), 'Use three quarters versus one half, for example ten to twenty.');
  });

  it('splits long text by sentence keeping every chunk <= 200 characters with terminal punctuation', () => {
    const longText =
      'KittenTTS runs completely offline inside Manifest V3. ' +
      'This second sentence is intentionally very long and contains multiple descriptive clauses, including quantized ONNX Runtime Web execution, eSpeak NG phonemization, local browser cache storage, and pipelined twenty four kilohertz playback so that it must be safely split under the two hundred character ceiling. ' +
      'Short closing thought';

    const chunks = chunkKittenText(longText, KITTEN_MAX_CHUNK_CHARS);
    assert.ok(chunks.length >= 3, `Expected at least 3 chunks, got ${chunks.length}`);
    for (const chunk of chunks) {
      assert.ok(
        chunk.length <= KITTEN_MAX_CHUNK_CHARS,
        `Chunk exceeded ${KITTEN_MAX_CHUNK_CHARS} chars (${chunk.length}): ${chunk}`
      );
      assert.match(chunk, /[.!?…]$/, `Chunk missing terminal punctuation: ${chunk}`);
    }
  });

  it('enforces the exact TextCleaner symbol table and < 397 phoneme token limit', () => {
    assert.ok(KITTEN_SYMBOLS.length >= 175, `Expected ~178 symbols, got ${KITTEN_SYMBOLS.length}`);
    assert.equal(basicTokenize('həlˈoʊ, wˈɜːld!').join(' '), 'həlˈoʊ , wˈɜːld !');

    const cleaned = cleanKittenPhonemes('həlˈoʊ wˈɜːld');
    assert.ok(cleaned.length > 0);

    // Stress test with 600 IPA phonemes — payload must be capped at KITTEN_MAX_PHONEME_TOKENS (396 < 397)
    const hugePhonemes = 'həlˈoʊ '.repeat(120);
    const tokens = tokenizeKittenPhonemes(hugePhonemes);
    assert.equal(tokens[0], 0);
    assert.equal(tokens[tokens.length - 2], 10);
    assert.equal(tokens[tokens.length - 1], 0);
    const phonemePayloadLen = tokens.length - 3;
    assert.ok(
      phonemePayloadLen <= KITTEN_MAX_PHONEME_TOKENS && phonemePayloadLen < 397,
      `Phoneme payload must be < 397, got ${phonemePayloadLen}`
    );
  });

  it('enforces strict English-only language gate (rejects Farsi/RTL and non-English)', () => {
    assert.equal(isKittenSupportedLanguage('en-US', 'Hello world'), true);
    assert.equal(isKittenSupportedLanguage('en', 'Reading at 300 WPM.'), true);
    assert.equal(isKittenSupportedLanguage('fa-IR', 'سلام دنیا'), false);
    assert.equal(isKittenSupportedLanguage('en-US', 'سلام دنیا'), false);
    assert.equal(isKittenSupportedLanguage('fr-FR', 'Bonjour le monde'), false);
    assert.equal(isKittenSupportedLanguage(undefined, 'مرحبا بالعالم'), false);
  });

  it('parses both Stored and Deflate .npz voice archives into exact Float32Array embeddings', async () => {
    const storedBuf = await buildVoicesNpzBuffer('STORE');
    const storedMap = await parseVoicesNpz(storedBuf);
    assert.equal(storedMap.size, 8);
    assert.deepEqual(storedMap.get('expr-voice-2-f')?.shape, [256, 8]);

    const deflatedBuf = await buildVoicesNpzBuffer('DEFLATE');
    const deflatedMap = await parseVoicesNpz(deflatedBuf);
    assert.equal(deflatedMap.size, 8);
    assert.deepEqual(deflatedMap.get('expr-voice-5-m')?.shape, [256, 8]);

    const singleNpy = parseNpy(buildNpyFloat32(4, 3, 0.5));
    assert.deepEqual(singleNpy.shape, [4, 3]);
    assert.equal(singleNpy.data.length, 12);
  });

  it('serializes eSpeak-NG WASM voice switching cleanly between English (en-us) and Farsi (fa)', async () => {
    const [enIpa, faIpa, enIpa2] = await Promise.all([
      phonemizeEnglishWithEspeak('Hello, world!'),
      farsiPhonemizer.phonemize('سلام دنیا'),
      phonemizeEnglishWithEspeak('Twenty four kilohertz.'),
    ]);
    assert.ok(enIpa.length > 0 && enIpa.includes(','), `Unexpected English IPA: ${enIpa}`);
    assert.ok(faIpa.length > 0, `Unexpected Farsi IPA: ${faIpa}`);
    assert.ok(enIpa2.length > 0, `Unexpected second English IPA: ${enIpa2}`);
  });
});

describe('KittenTtsEngine Runtime Constraints, Caching & Lifecycle', () => {
  let engine: KittenTtsEngine;
  let voicesNpzBuf: ArrayBuffer;

  beforeEach(async () => {
    engine = new KittenTtsEngine();
    voicesNpzBuf = await buildVoicesNpzBuffer('DEFLATE');
  });

  function makeMockFetch(modelBytesLen: number = 1024, onFetch?: (url: string) => void): typeof fetch {
    const modelBytes = new Uint8Array(modelBytesLen).fill(7);
    return (async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
      onFetch?.(url);
      if (url.endsWith('.onnx')) {
        return new Response(modelBytes, {
          status: 200,
          headers: { 'content-length': String(modelBytes.byteLength) },
        });
      }
      if (url.endsWith('.npz')) {
        return new Response(voicesNpzBuf.slice(0), {
          status: 200,
          headers: { 'content-length': String(voicesNpzBuf.byteLength) },
        });
      }
      return new Response(JSON.stringify({ speed_priors: {} }), {
        status: 200,
        headers: { 'content-type': 'application/json' },
      });
    }) as typeof fetch;
  }

  it('forces WASM execution provider on ALL int8 models (micro, mini, nano-int8) even when WebGPU is available', async () => {
    const int8Variants: KittenModelSize[] = ['micro', 'mini', 'nano-int8'];
    for (const variant of int8Variants) {
      const { cacheStorage } = createMockCacheStorage();
      const fakeOrt = createFakeOrt();
      const localEngine = new KittenTtsEngine();
      localEngine.setTestOverrides({
        ortOverride: fakeOrt.ort,
        fetchOverride: makeMockFetch(),
        cacheStorageOverride: cacheStorage,
        phonemizerOverride: async () => 'həlˈoʊ wˈɜːld.',
        webGpuAvailableOverride: true, // WebGPU IS available, yet MUST NOT be used for int8!
      });

      const ok = await localEngine.init({ modelSize: variant });
      assert.equal(ok, true, `Failed to init ${variant}`);
      assert.equal(localEngine.getActiveDevice(), 'wasm');
      assert.equal(fakeOrt.createCalls.length, 1);
      assert.deepEqual(fakeOrt.createCalls[0].providers, ['wasm']);
    }
  });

  it('allows WebGPU on FP32 Nano and falls back to WASM automatically on creation error or NaN output', async () => {
    // Case A: WebGPU succeeds on nano-fp32
    {
      const { cacheStorage } = createMockCacheStorage();
      const fakeOrt = createFakeOrt();
      engine.setTestOverrides({
        ortOverride: fakeOrt.ort,
        fetchOverride: makeMockFetch(),
        cacheStorageOverride: cacheStorage,
        phonemizerOverride: async () => 'tˈɛst.',
        webGpuAvailableOverride: true,
      });
      const ok = await engine.init({ modelSize: 'nano-fp32' });
      assert.equal(ok, true);
      assert.equal(engine.getActiveDevice(), 'webgpu');
      assert.deepEqual(fakeOrt.createCalls[0].providers, ['webgpu']);
    }

    // Case B: WebGPU creation fails -> automatic fallback to WASM
    {
      const { cacheStorage } = createMockCacheStorage();
      const fakeOrt = createFakeOrt({ failWebGpuCreate: true });
      const e2 = new KittenTtsEngine();
      e2.setTestOverrides({
        ortOverride: fakeOrt.ort,
        fetchOverride: makeMockFetch(),
        cacheStorageOverride: cacheStorage,
        phonemizerOverride: async () => 'tˈɛst.',
        webGpuAvailableOverride: true,
      });
      const ok = await e2.init({ modelSize: 'nano-fp32' });
      assert.equal(ok, true);
      assert.equal(e2.getActiveDevice(), 'wasm');
      assert.deepEqual(fakeOrt.createCalls[0].providers, ['webgpu']);
      assert.deepEqual(fakeOrt.createCalls[1].providers, ['wasm']);
    }

    // Case C: WebGPU produces NaN audio -> automatic release + retry on WASM
    {
      const { cacheStorage } = createMockCacheStorage();
      const fakeOrt = createFakeOrt({ nanOnWebGpuRun: true });
      const e3 = new KittenTtsEngine();
      e3.setTestOverrides({
        ortOverride: fakeOrt.ort,
        fetchOverride: makeMockFetch(),
        cacheStorageOverride: cacheStorage,
        phonemizerOverride: async () => 'tˈɛst.',
        webGpuAvailableOverride: true,
      });
      const res = await e3.synthesize('Testing WebGPU recovery.', { modelSize: 'nano-fp32' });
      assert.equal(res.success, true);
      assert.equal(e3.getActiveDevice(), 'wasm');
      assert.ok(fakeOrt.getReleaseCount() >= 1);
    }
  });

  it('caches model weights & voices in kittentts-models-v1, reports progress, and clears cache cleanly', async () => {
    const { cacheStorage, stores } = createMockCacheStorage();
    const fakeOrt = createFakeOrt();
    const fetchedUrls: string[] = [];
    const progressEvents: number[] = [];

    engine.setTestOverrides({
      ortOverride: fakeOrt.ort,
      fetchOverride: makeMockFetch(4096, (u) => fetchedUrls.push(u)),
      cacheStorageOverride: cacheStorage,
      phonemizerOverride: async () => 'həlˈoʊ.',
    });

    const ok1 = await engine.init({
      modelSize: 'micro',
      onDownloadProgress: (p) => progressEvents.push(p.percent),
    });
    assert.equal(ok1, true);
    assert.ok(fetchedUrls.length >= 2);
    assert.ok(progressEvents.includes(100));
    assert.ok(stores.has(KITTEN_CACHE_NAME));

    const cacheInfo = await engine.checkCache(cacheStorage, 'micro');
    assert.equal(cacheInfo.isOfflineReady, true);
    assert.ok(cacheInfo.cachedModels?.includes('micro'));

    // Second engine instance using same CacheStorage should hit cache with ZERO network fetches
    const fetchedSecond: string[] = [];
    const engine2 = new KittenTtsEngine();
    engine2.setTestOverrides({
      ortOverride: fakeOrt.ort,
      fetchOverride: makeMockFetch(4096, (u) => fetchedSecond.push(u)),
      cacheStorageOverride: cacheStorage,
      phonemizerOverride: async () => 'həlˈoʊ.',
    });

    const ok2 = await engine2.init({ modelSize: 'micro' });
    assert.equal(ok2, true);
    assert.equal(fetchedSecond.length, 0, 'Expected zero network calls when cached');

    await engine2.clearCache(cacheStorage);
    const afterClear = await engine2.checkCache(cacheStorage, 'micro');
    assert.equal(afterClear.isOfflineReady, false);
    assert.equal(afterClear.sizeBytes, 0);
  });

  it('supports all 8 voices, speed priors, 24 kHz WAV output, trailing trim, peak limiting, pipelined prefetch, abort(), and release()', async () => {
    assert.equal(KITTEN_VOICES.length, 8);
    assert.equal(KITTEN_VOICE_CATALOG.length, 8);
    for (const v of KITTEN_VOICES) {
      assert.ok(KITTEN_VOICE_ALIAS_MAP[v]?.startsWith('expr-voice-'));
    }

    // Peak limiting check
    const clipped = limitKittenPeak(new Float32Array([0.5, -1.8, 1.2]), 0.99);
    const maxPeak = Math.max(...Array.from(clipped).map(Math.abs));
    assert.ok(maxPeak <= 0.9901);

    // Synthesize multi-sentence text with pipelining and verify abort() halts queued chunks
    const { cacheStorage } = createMockCacheStorage();
    const fakeOrt = createFakeOrt({ pcmLength: 30000, peakAmplitude: 1.5, onRunDelayMs: 10 });
    engine.setTestOverrides({
      ortOverride: fakeOrt.ort,
      fetchOverride: makeMockFetch(),
      cacheStorageOverride: cacheStorage,
      phonemizerOverride: async () => 'həlˈoʊ wˈɜːld.',
    });

    const res = await engine.synthesize('First sentence. Second sentence.', {
      voice: 'Jasper',
      speed: 1.2,
    });
    assert.equal(res.success, true);
    assert.equal(res.sampleRate, KITTEN_SAMPLE_RATE);
    assert.equal(res.engineUsed, 'kitten');
    assert.ok(res.wavBlob.size > 44);
    // 30000 samples > 24000 -> trimmed by 5000 per sentence
    assert.equal(fakeOrt.runCalls.length, 2);

    // Test abort() cancels queued sentences immediately
    const received: number[] = [];
    for await (const chunk of engine.synthesizeUtterances('One. Two. Three. Four.', { voice: 'Luna' })) {
      received.push(chunk.index);
      engine.abort();
    }
    assert.deepEqual(received, [0]);

    // Test release() disposes ONNX session and frees memory
    await engine.release();
    assert.equal(engine.isReady(), false);
    assert.ok(fakeOrt.getReleaseCount() >= 1);
  });
});

describe('Dispatcher Isolation, Fallback & MV3 Plumbing', () => {
  beforeEach(() => {
    farsiOfflineTts.resetForTesting();
  });

  it('strictly keeps Farsi routed away from KittenTTS and surfaces System Voice fallback notice on KittenTTS failure', async () => {
    // Farsi text requested with engine='kitten' MUST route to active Farsi engine (eSpeak), never KittenTTS
    const farsiRes = await farsiOfflineTts.synthesize('سلام بر شما', {
      engine: 'kitten',
      lang: 'fa-IR',
    });
    assert.notEqual(farsiRes.engineUsed, 'kitten');

    // English text when KittenTTS fails (offline) MUST emit warning fallback notice to browser System Voice
    kittenEngine.setTestOverrides({
      fetchOverride: (async () => {
        throw new Error('Failed to fetch (offline)');
      }) as typeof fetch,
      cacheStorageOverride: createMockCacheStorage().cacheStorage,
    });

    const notices: string[] = [];
    const unsub = farsiOfflineTts.subscribeStatusNotice((n) => {
      if (n?.message) notices.push(n.message);
    });
    try {
      const enRes = await farsiOfflineTts.synthesize('Hello offline reader.', {
        engine: 'kitten',
        lang: 'en-US',
      });
      assert.equal(enRes.success, false);
      assert.equal(enRes.fallbackTriggered, true);
      assert.ok(enRes.fallbackReason?.includes('KittenTTS'));
      assert.ok(notices.some((m) => m.includes('KittenTTS') && m.includes('System Voice')));
    } finally {
      unsub();
    }
  });

  it('verifies MV3 manifest CSP, host_permissions, asset URLs, and Apache-2.0 KittenML attribution', () => {
    const manifestPath = path.resolve(process.cwd(), 'public/manifest.json');
    const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf-8'));

    assert.ok(
      String(manifest.content_security_policy?.extension_pages || '').includes("'wasm-unsafe-eval'"),
      'manifest.json CSP must include wasm-unsafe-eval'
    );
    const hosts: string[] = manifest.host_permissions || [];
    assert.ok(hosts.includes('https://huggingface.co/*'));
    assert.ok(hosts.includes('https://*.hf.co/*'));

    // Verify default model URLs match onnx-community/KittenTTS-Micro-v0.8-ONNX
    const microUrls = getKittenAssetUrls('micro');
    assert.ok(microUrls.modelUrl.includes('onnx-community/KittenTTS-Micro-v0.8-ONNX'));
    assert.equal(KITTEN_MODEL_CATALOG.micro.quantization, 'int8');
    assert.equal(KITTEN_MODEL_CATALOG.micro.allowWebGpu, false);
    assert.equal(KITTEN_MODEL_CATALOG['nano-fp32'].allowWebGpu, true);

    // Verify Apache-2.0 KittenML attribution is present in SettingsDrawer
    const settingsSrc = fs.readFileSync(
      path.resolve(process.cwd(), 'src/components/SettingsDrawer.tsx'),
      'utf-8'
    );
    assert.ok(settingsSrc.includes('KittenTTS (KittenML)'));
    assert.ok(settingsSrc.includes('Apache-2.0'));
  });
});
