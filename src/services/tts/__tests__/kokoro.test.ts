import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import {
  isKokoroSupportedLanguage,
  normalizeTextForKokoro,
  splitKokoroSentences,
} from '../kokoroNormalizer';
import {
  KokoroEngine,
  kokoroEngine,
  KOKORO_MODEL_ID,
  KOKORO_DTYPE,
  KOKORO_SAMPLE_RATE,
  TRANSFORMERS_CACHE_NAME,
  KOKORO_VOICE_CATALOG,
  limitPeak,
} from '../kokoroEngine';
import { validateWavBuffer } from '../audioUtils';
import { farsiOfflineTts } from '../farsiOfflineTTS';
import { espeakEngine } from '../espeakEngine';

function createMockCacheStorage(initialEntries: Record<string, Record<string, Uint8Array>>) {
  const buckets = new Map<string, Map<string, Uint8Array>>();
  for (const [name, entries] of Object.entries(initialEntries)) {
    const map = new Map<string, Uint8Array>();
    for (const [url, bytes] of Object.entries(entries)) {
      map.set(url, bytes);
    }
    buckets.set(name, map);
  }

  const storage: any = {
    async has(name: string) {
      return buckets.has(name);
    },
    async open(name: string) {
      if (!buckets.has(name)) {
        buckets.set(name, new Map());
      }
      const bucket = buckets.get(name)!;
      return {
        async keys() {
          return Array.from(bucket.keys()).map((url) => ({ url }));
        },
        async match(req: any) {
          const url = typeof req === 'string' ? req : req?.url;
          const bytes = bucket.get(url);
          if (!bytes) return undefined;
          return {
            headers: {
              get(h: string) {
                return h.toLowerCase() === 'content-length' ? String(bytes.byteLength) : null;
              },
            },
            async arrayBuffer() {
              return bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength);
            },
          };
        },
        async delete(req: any) {
          const url = typeof req === 'string' ? req : req?.url;
          return bucket.delete(url);
        },
      };
    },
    getBucketKeys(name: string) {
      return Array.from(buckets.get(name)?.keys() || []);
    },
  };

  return storage as CacheStorage & { getBucketKeys: (name: string) => string[] };
}

test('isKokoroSupportedLanguage strictly accepts English and rejects Farsi/RTL/unsupported languages', () => {
  assert.equal(isKokoroSupportedLanguage('en-US', 'Hello world, ready to read.'), true);
  assert.equal(isKokoroSupportedLanguage('en-GB', 'British English narration.'), true);
  assert.equal(isKokoroSupportedLanguage('en', 'Simple English sentence.'), true);
  assert.equal(isKokoroSupportedLanguage(undefined, 'Auto detected English passage.'), true);

  // Strict Farsi / RTL rejection even if lang is erroneously set to en-US
  assert.equal(isKokoroSupportedLanguage('fa-IR', 'سلام دنیا'), false);
  assert.equal(isKokoroSupportedLanguage('fa', 'این یک متن فارسی است.'), false);
  assert.equal(isKokoroSupportedLanguage('en-US', 'سلام دنیا'), false);
  assert.equal(isKokoroSupportedLanguage('en-US', 'Hello سلام mixed Persian text'), false);
  assert.equal(isKokoroSupportedLanguage(undefined, 'مرحبا بالعالم'), false);
  assert.equal(isKokoroSupportedLanguage('en-US', 'שלום עולם'), false);

  // Non-English Latin languages are not routed to Kokoro
  assert.equal(isKokoroSupportedLanguage('fr-FR', 'Bonjour tout le monde'), false);
  assert.equal(isKokoroSupportedLanguage('de-DE', 'Guten Tag Welt'), false);
  assert.equal(isKokoroSupportedLanguage('en-US', '   '), false);
});

test('normalizeTextForKokoro and splitKokoroSentences clean punctuation and preserve abbreviations', () => {
  const normalized = normalizeTextForKokoro('Dr.\u00A0Smith\u200B said “hello”—it’s a\u200C test…');
  assert.equal(normalized, 'Dr. Smith said "hello", it\'s a test...');

  const sentences = splitKokoroSentences(
    'Dr. Smith arrived at 9 a.m. He opened the book! Was it interesting? Yes, very much.'
  );
  assert.equal(sentences.length, 4);
  assert.equal(sentences[0], 'Dr. Smith arrived at 9 a.m.');
  assert.equal(sentences[1], 'He opened the book!');
  assert.equal(sentences[2], 'Was it interesting?');
  assert.equal(sentences[3], 'Yes, very much.');
});

test('limitPeak clamps waveforms exceeding 0.99 without altering quiet audio', () => {
  const quiet = new Float32Array([0.1, -0.25, 0.5]);
  const quietOut = limitPeak(quiet);
  assert.deepEqual(Array.from(quietOut), Array.from(quiet));

  const loud = new Float32Array([0.5, -2.0, 1.5]);
  const loudOut = limitPeak(loud, 0.99);
  const maxAbs = Math.max(...Array.from(loudOut).map((v) => Math.abs(v)));
  assert.ok(maxAbs <= 0.9901 && maxAbs >= 0.989);
});

test('KokoroEngine initializes q8 wasm runtime on /wasm/transformers/, produces valid 24kHz WAV, and supports abort()', async () => {
  const engine = new KokoroEngine();
  const capturedEnv: any = {
    allowLocalModels: true,
    allowRemoteModels: false,
    useBrowserCache: false,
    backends: {
      onnx: {
        wasm: {
          wasmPaths: '',
          numThreads: 4,
        },
      },
    },
  };

  let receivedModelId = '';
  let receivedOptions: any = null;
  const generatedSentences: string[] = [];

  engine.setTestOverrides({
    kokoroModuleOverride: {
      env: capturedEnv,
      KokoroTTS: {
        from_pretrained: async (modelId: string, opts: any) => {
          receivedModelId = modelId;
          receivedOptions = opts;
          opts?.progress_callback?.({
            status: 'progress',
            file: 'onnx/model_quantized.onnx',
            loaded: 46_000_000,
            total: 92_000_000,
            progress: 50,
          });
          opts?.progress_callback?.({
            status: 'done',
            file: 'onnx/model_quantized.onnx',
            loaded: 92_000_000,
            total: 92_000_000,
            progress: 100,
          });
          return {
            generate: async (sentence: string, genOpts?: { voice?: string; speed?: number }) => {
              generatedSentences.push(`${genOpts?.voice}:${sentence}`);
              const pcm = new Float32Array(2400);
              for (let i = 0; i < pcm.length; i++) {
                pcm[i] = Math.sin((2 * Math.PI * 440 * i) / KOKORO_SAMPLE_RATE) * 1.4; // intentionally > 0.99 to exercise limitPeak
              }
              return { audio: pcm, sampling_rate: KOKORO_SAMPLE_RATE };
            },
          };
        },
      },
    },
  });

  const progressEvents: number[] = [];
  const res = await engine.synthesize('Hello world. Second sentence here.', {
    lang: 'en-US',
    voice: 'bf_emma',
    speed: 1.1,
    onDownloadProgress: (p) => progressEvents.push(p.percent),
  });

  assert.equal(res.success, true);
  assert.equal(res.engineUsed, 'kokoro');
  assert.equal(res.sampleRate, KOKORO_SAMPLE_RATE);
  assert.equal(receivedModelId, KOKORO_MODEL_ID);
  assert.equal(receivedOptions?.dtype, KOKORO_DTYPE);
  assert.equal(receivedOptions?.device, 'wasm');
  assert.equal(capturedEnv.backends.onnx.wasm.wasmPaths, '/wasm/transformers/');
  assert.equal(capturedEnv.backends.onnx.wasm.numThreads, 1);
  assert.ok(progressEvents.some((p) => p >= 50));
  assert.equal(generatedSentences.length, 2);
  assert.ok(generatedSentences[0].startsWith('bf_emma:'));

  const wavBytes = await res.wavBlob.arrayBuffer();
  const wavCheck = validateWavBuffer(wavBytes);
  assert.equal(wavCheck.valid, true);
  assert.equal(wavCheck.sampleRate, KOKORO_SAMPLE_RATE);

  // Streaming + immediate abort stops queued sentences
  const streamed: string[] = [];
  for await (const chunk of engine.synthesizeUtterances('First sentence. Second sentence. Third sentence.', {
    lang: 'en-US',
    voice: 'af_heart',
  })) {
    streamed.push(chunk.sentence);
    const peak = Math.max(...Array.from(chunk.pcm).map((v) => Math.abs(v)));
    assert.ok(peak <= 0.991);
    engine.abort();
  }
  assert.equal(streamed.length, 1);

  // Direct Farsi call to KokoroEngine must fail immediately without calling generate()
  const countBeforeFarsi = generatedSentences.length;
  const farsiRes = await engine.synthesize('سلام دنیا', { lang: 'fa-IR' });
  assert.equal(farsiRes.success, false);
  assert.equal(generatedSentences.length, countBeforeFarsi);

  engine.resetForTesting();
});

test('KokoroEngine checkCache and clearCache scope deletions strictly to Kokoro-82M entries in transformers-cache', async () => {
  const mockCaches = createMockCacheStorage({
    [TRANSFORMERS_CACHE_NAME]: {
      'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/onnx/model_quantized.onnx':
        new Uint8Array(4096),
      'https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX/resolve/main/voices/af_heart.bin':
        new Uint8Array(1024),
      'https://huggingface.co/other-org/unrelated-model/resolve/main/model.onnx':
        new Uint8Array(2048),
    },
  });

  const engine = new KokoroEngine();
  const before = await engine.checkCache(mockCaches);
  assert.equal(before.isOfflineReady, true);
  assert.equal(before.status, 'ready');
  assert.equal(before.sizeBytes, 5120);

  await engine.clearCache(mockCaches);
  const after = await engine.checkCache(mockCaches);
  assert.equal(after.isOfflineReady, false);
  assert.equal(after.status, 'not_cached');
  assert.equal(after.sizeBytes, 0);

  // Unrelated model in transformers-cache must remain untouched
  const remaining = mockCaches.getBucketKeys(TRANSFORMERS_CACHE_NAME);
  assert.deepEqual(remaining, [
    'https://huggingface.co/other-org/unrelated-model/resolve/main/model.onnx',
  ]);
});

test('farsiOfflineTts strictly routes Farsi away from Kokoro and emits System fallback notice on English Kokoro failure', async () => {
  farsiOfflineTts.resetForTesting();
  let kokoroLoadCalls = 0;

  kokoroEngine.setTestOverrides({
    kokoroModuleOverride: {
      KokoroTTS: {
        from_pretrained: async () => {
          kokoroLoadCalls++;
          throw new Error('Offline before first model cache');
        },
      },
    },
  });

  // Stub espeak synthesize so Farsi routing works without spawning WASM in unit test
  const origEspeakSynth = espeakEngine.synthesize.bind(espeakEngine);
  let espeakCallCount = 0;
  (espeakEngine as any).synthesize = async () => {
    espeakCallCount++;
    return {
      success: true,
      wavBlob: new Blob([new Uint8Array(64)], { type: 'audio/wav' }),
      durationMs: 400,
      sampleRate: 22050,
      engineUsed: 'espeak',
    };
  };

  try {
    // 1. Farsi text with engine: 'kokoro' MUST reroute to active Farsi engine with 0 Kokoro calls
    farsiOfflineTts.setEngine('espeak');
    const farsiRes = await farsiOfflineTts.synthesize('این یک متن فارسی است.', {
      engine: 'kokoro',
      lang: 'fa-IR',
    });
    assert.equal(farsiRes.success, true);
    assert.equal(farsiRes.engineUsed, 'espeak');
    assert.equal(kokoroLoadCalls, 0);
    assert.equal(espeakCallCount, 1);

    // 2. English text with engine: 'kokoro' when Kokoro fails emits System fallback notice and NEVER calls Persian eSpeak
    let capturedFallbackNotice = '';
    const notices: any[] = [];
    const unsub = farsiOfflineTts.subscribeStatusNotice((n) => {
      if (n) notices.push(n);
    });

    const enRes = await farsiOfflineTts.synthesize('Hello from English reader.', {
      engine: 'kokoro',
      lang: 'en-US',
      onFallback: (msg) => {
        capturedFallbackNotice = msg;
      },
    });
    unsub();

    assert.equal(enRes.success, false);
    assert.equal(enRes.engineUsed, 'kokoro');
    assert.equal(enRes.fallbackTriggered, true);
    assert.equal(kokoroLoadCalls, 1);
    assert.equal(espeakCallCount, 1); // unchanged — Persian eSpeak was NOT invoked for English!
    assert.match(capturedFallbackNotice, /System Voice/i);
    assert.ok(notices.some((n) => n.requestedEngine === 'kokoro' && n.fallbackEngine === 'system'));
  } finally {
    (espeakEngine as any).synthesize = origEspeakSynth;
    farsiOfflineTts.resetForTesting();
  }
});

test('MV3 manifest, voice catalog, and SettingsDrawer expose required Kokoro-82M assets, controls, and Apache 2.0 attribution', () => {
  assert.equal(KOKORO_VOICE_CATALOG.length, 8);
  assert.ok(KOKORO_VOICE_CATALOG.some((v) => v.id === 'af_heart'));
  assert.ok(KOKORO_VOICE_CATALOG.some((v) => v.id === 'bm_george'));

  const manifestPath = path.resolve(process.cwd(), 'public/manifest.json');
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  assert.match(manifest.content_security_policy.extension_pages, /wasm-unsafe-eval/);
  assert.ok(manifest.host_permissions.includes('https://huggingface.co/*'));
  assert.ok(manifest.host_permissions.includes('https://*.hf.co/*'));
  const resources: string[] = manifest.web_accessible_resources?.[0]?.resources || [];
  assert.ok(resources.includes('wasm/transformers/*'));

  const drawerSource = [
    fs.readFileSync(path.resolve(process.cwd(), 'src/components/SettingsDrawer.tsx'), 'utf8'),
    fs.readFileSync(path.resolve(process.cwd(), 'src/components/settings/EnglishTtsPanel.tsx'), 'utf8'),
  ].join('\n');
  assert.match(drawerSource, /english-engine-kokoro-btn/);
  assert.match(drawerSource, /clear-kokoro-cache-btn/);
  assert.match(drawerSource, /https:\/\/huggingface\.co\/onnx-community\/Kokoro-82M-v1\.0-ONNX/);
  assert.match(drawerSource, /Apache 2\.0/);
});

test('Phase 3: KokoroEngine configures Transformers env flags, chrome.runtime.getURL wasmPaths, WebGPU fallback, message bus progress, and pipelined lookahead with clean abort()', async () => {
  const engine = new KokoroEngine();
  const capturedEnv: any = {
    allowLocalModels: true,
    useBrowserCache: false,
    wasmPaths: '',
    backends: {
      onnx: {
        wasm: {
          wasmPaths: '',
          numThreads: 4,
        },
      },
    },
  };

  const sentMessages: any[] = [];
  const prevChrome = (globalThis as any).chrome;
  (globalThis as any).chrome = {
    runtime: {
      getURL: (p: string) => `chrome-extension://test-id/${p}`,
      sendMessage: (msg: any, cb?: () => void) => {
        sentMessages.push(msg);
        cb?.();
      },
    },
  };

  const loadAttempts: Array<{ dtype?: string; device?: string }> = [];
  const startedSentences: string[] = [];

  engine.setTestOverrides({
    webGpuAvailableOverride: true,
    kokoroModuleOverride: {
      env: capturedEnv,
      KokoroTTS: {
        from_pretrained: async (_modelId: string, opts: any) => {
          loadAttempts.push({ dtype: opts?.dtype, device: opts?.device });
          if (opts?.device === 'webgpu') {
            throw new Error('WebGPU adapter lost');
          }
          opts?.progress_callback?.({
            status: 'progress',
            file: 'onnx/model_quantized.onnx',
            loaded: 64_000_000,
            total: 92_000_000,
            progress: 70,
          });
          return {
            generate: async (sentence: string) => {
              startedSentences.push(sentence);
              const pcm = new Float32Array(1200);
              pcm.fill(0.25);
              return { audio: pcm, sampling_rate: KOKORO_SAMPLE_RATE };
            },
          };
        },
      },
    },
  });

  try {
    // 1. Optional WebGPU detection cleanly falls back to q8 WASM
    const ok = await engine.init({ preferWebGpu: true });
    assert.equal(ok, true);
    assert.deepEqual(loadAttempts, [
      { dtype: 'fp32', device: 'webgpu' },
      { dtype: 'q8', device: 'wasm' },
    ]);
    assert.equal(engine.getActiveDevice(), 'wasm');

    // 2. Transformers.js env flags & chrome.runtime.getURL wasmPaths configured
    assert.equal(capturedEnv.allowLocalModels, false);
    assert.equal(capturedEnv.useBrowserCache, true);
    assert.equal(capturedEnv.backends.onnx.wasm.wasmPaths, 'chrome-extension://test-id/wasm/transformers/');
    assert.equal(capturedEnv.backends.onnx.wasm.numThreads, 1);

    // 3. Progress callback forwarded to background/UI message bus with target: TTS_CLIENT
    assert.ok(
      sentMessages.some(
        (m) =>
          m.target === 'TTS_CLIENT' &&
          m.action === 'DOWNLOAD_PROGRESS' &&
          m.engine === 'kokoro' &&
          m.percent >= 70
      ),
      'DOWNLOAD_PROGRESS must be forwarded to TTS_CLIENT with Kokoro download percentage'
    );

    // 4. Pipelined synthesis: while sentence 1 is yielded for playback, sentence 2 is already prefetched
    const yielded: string[] = [];
    for await (const chunk of engine.synthesizeUtterances(
      'Sentence one plays first. Sentence two prefetches in background. Sentence three must not run after abort.',
      { lang: 'en-US', voice: 'af_heart' }
    )) {
      yielded.push(chunk.sentence);
      // At the moment chunk 0 is yielded, sentence 2 has already started background synthesis!
      assert.equal(startedSentences.length, 2);
      assert.match(startedSentences[1], /Sentence two prefetches/);
      // Abort during sentence 1 playback -> sentence 2 is discarded and sentence 3 is never started
      engine.abort();
    }

    assert.equal(yielded.length, 1);
    assert.equal(startedSentences.length, 2, 'Sentence 3 must never start after abort()');
    assert.equal(engine.isSpeaking(), false);
  } finally {
    if (prevChrome === undefined) {
      delete (globalThis as any).chrome;
    } else {
      (globalThis as any).chrome = prevChrome;
    }
    engine.resetForTesting();
  }
});

test('Phase 4: dispatcher, curated voices, ExtensionHubModal/SettingsDrawer controls, and fallback status notices are wired end-to-end', () => {
  const curatedIds = KOKORO_VOICE_CATALOG.map((v) => v.id);
  for (const requiredVoice of ['af_heart', 'af_bella', 'am_michael', 'bf_emma'] as const) {
    assert.ok(curatedIds.includes(requiredVoice), `Missing curated Kokoro voice: ${requiredVoice}`);
  }

  farsiOfflineTts.resetForTesting();
  const captured: any[] = [];
  const unsub = farsiOfflineTts.subscribeStatusNotice((n) => {
    if (n) captured.push(n);
  });
  farsiOfflineTts.reportFallbackNotice('kokoro', 'system', 'Out of memory');
  unsub();

  assert.ok(
    captured.some(
      (n) =>
        n.requestedEngine === 'kokoro' &&
        n.fallbackEngine === 'system' &&
        /Kokoro-82M unavailable/i.test(n.message) &&
        /Out of memory/i.test(n.message)
    ),
    'reportFallbackNotice must emit a clear Kokoro -> System Voice fallback notice'
  );

  const hubSource = fs.readFileSync(
    path.resolve(process.cwd(), 'src/components/ExtensionHubModal.tsx'),
    'utf8'
  );
  assert.match(hubSource, /Kokoro-82M \(Local q8\)/);
  assert.match(hubSource, /kokoroCache\.downloadProgress/);

  const appSource = [
    fs.readFileSync(path.resolve(process.cwd(), 'src/App.tsx'), 'utf8'),
    fs.readFileSync(path.resolve(process.cwd(), 'src/hooks/useTtsDownloadStatus.ts'), 'utf8'),
  ].join('\n');
  assert.match(appSource, /subscribeKokoroCache/);
  assert.match(appSource, /subscribeStatusNotice/);
});
