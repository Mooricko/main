import { useState, useEffect } from 'react';
import { ReaderSettings } from '../types';
import { speechNarrator, VoiceOption } from '../utils/speechNarration';
import { farsiOfflineTts } from '../services/tts/farsiOfflineTTS';
import {
  PiperCacheInfo,
  TinyAvaCacheInfo,
  KokoroCacheInfo,
  KittenCacheInfo,
  TinyAvaVoiceId,
  KokoroVoiceId,
  KittenVoiceId,
  KittenModelSize,
  FarsiTtsEngineType,
  CustomTtsConfig,
  isKittenModelSize,
} from '../services/tts/types';
import { KOKORO_MODEL_ID } from '../services/tts/kokoroEngine';
import {
  KITTEN_MODEL_CATALOG,
  DEFAULT_KITTEN_MODEL_SIZE,
} from '../services/tts/kittenEngine';
import {
  loadCustomTtsConfig,
  saveCustomTtsConfig,
  clearCustomTtsConfig,
  DEFAULT_CUSTOM_TTS_CONFIG,
} from '../services/tts/customTtsConfig';

export interface UseTtsSettingsOptions {
  settings: ReaderSettings;
  onUpdateSettings: (updater: Partial<ReaderSettings>) => void;
  isFarsiContent: boolean;
}

export function useTtsSettings({
  settings,
  onUpdateSettings,
  isFarsiContent,
}: UseTtsSettingsOptions) {
  const [availableVoices, setAvailableVoices] = useState<VoiceOption[]>([]);
  const [isPreviewPlaying, setIsPreviewPlaying] = useState(false);
  const isSpeechSupported = speechNarrator.isSupported();

  // Smart Language Detection: Auto-detect Farsi vs English based on input text
  const [selectedTtsLang, setSelectedTtsLang] = useState<'english' | 'farsi'>(() =>
    isFarsiContent ? 'farsi' : 'english'
  );

  useEffect(() => {
    setSelectedTtsLang(isFarsiContent ? 'farsi' : 'english');
  }, [isFarsiContent]);

  // English Custom Endpoint, Kokoro-82M & KittenTTS Local Neural State
  const [englishCustomConfig, setEnglishCustomConfig] = useState<CustomTtsConfig>(DEFAULT_CUSTOM_TTS_CONFIG);
  const [englishCustomKeyInput, setEnglishCustomKeyInput] = useState('');
  const [isEnglishCustomTesting, setIsEnglishCustomTesting] = useState(false);
  const [englishTtsNotice, setEnglishTtsNotice] = useState<string | null>(null);
  const [kokoroCache, setKokoroCache] = useState<KokoroCacheInfo>({
    status: 'not_cached',
    modelName: KOKORO_MODEL_ID,
    dtype: 'q8',
    sizeBytes: 0,
    downloadProgress: 0,
    isOfflineReady: false,
  });
  const [isKokoroPreviewPlaying, setIsKokoroPreviewPlaying] = useState(false);
  const [kittenCache, setKittenCache] = useState<KittenCacheInfo>({
    status: 'not_cached',
    modelSize: DEFAULT_KITTEN_MODEL_SIZE,
    modelName: KITTEN_MODEL_CATALOG[DEFAULT_KITTEN_MODEL_SIZE].repoId,
    quantization: KITTEN_MODEL_CATALOG[DEFAULT_KITTEN_MODEL_SIZE].quantization,
    activeDevice: 'wasm',
    sizeBytes: 0,
    downloadProgress: 0,
    cachedModels: [],
    isOfflineReady: false,
  });
  const [isKittenPreviewPlaying, setIsKittenPreviewPlaying] = useState(false);

  // Offline Farsi TTS (eSpeak NG / Piper / tiny-ava v2) & Farsi Custom Endpoint State
  const [piperCache, setPiperCache] = useState<PiperCacheInfo>({
    status: 'not_cached',
    modelName: 'fa_IR-amir-medium',
    sizeBytes: 0,
    downloadProgress: 0,
    isOfflineReady: false,
  });
  const [tinyAvaCache, setTinyAvaCache] = useState<TinyAvaCacheInfo>({
    status: 'not_cached',
    modelName: 'tiny-ava-v2',
    sizeBytes: 0,
    downloadProgress: 0,
    isOfflineReady: false,
  });
  const [isFarsiPreviewPlaying, setIsFarsiPreviewPlaying] = useState(false);
  const [farsiTtsNotice, setFarsiTtsNotice] = useState<string | null>(null);
  const [farsiCustomConfig, setFarsiCustomConfig] = useState<CustomTtsConfig>(DEFAULT_CUSTOM_TTS_CONFIG);
  const [farsiCustomKeyInput, setFarsiCustomKeyInput] = useState('');
  const [isFarsiCustomTesting, setIsFarsiCustomTesting] = useState(false);

  useEffect(() => {
    const unsubPiper = farsiOfflineTts.subscribePiperCache((info) => {
      setPiperCache(info);
    });
    const unsubTinyAva = farsiOfflineTts.subscribeTinyAvaCache((info) => {
      setTinyAvaCache(info);
    });
    const unsubKokoro = farsiOfflineTts.subscribeKokoroCache((info) => {
      setKokoroCache(info);
    });
    const unsubKitten = farsiOfflineTts.subscribeKittenCache((info) => {
      setKittenCache(info);
    });
    const unsubStatusNotice = farsiOfflineTts.subscribeStatusNotice((notice) => {
      if (!notice?.message) return;
      if (notice.requestedEngine === 'kokoro' || notice.requestedEngine === 'kitten') {
        setEnglishTtsNotice(notice.message);
      } else {
        setFarsiTtsNotice(notice.message);
      }
    });

    loadCustomTtsConfig('english').then((cfg) => {
      if (cfg) {
        setEnglishCustomConfig({ ...DEFAULT_CUSTOM_TTS_CONFIG, ...cfg });
        setEnglishCustomKeyInput(cfg.apiKey || '');
      }
    });

    loadCustomTtsConfig('farsi').then((cfg) => {
      if (cfg) {
        setFarsiCustomConfig({ ...DEFAULT_CUSTOM_TTS_CONFIG, ...cfg });
        setFarsiCustomKeyInput(cfg.apiKey || '');
      }
    });

    return () => {
      unsubPiper();
      unsubTinyAva();
      unsubKokoro();
      unsubKitten();
      unsubStatusNotice();
    };
  }, []);

  useEffect(() => {
    if (!isSpeechSupported) return;
    setAvailableVoices(speechNarrator.getVoices());
    const unsub = speechNarrator.onVoicesChanged(() => {
      setAvailableVoices(speechNarrator.getVoices());
    });
    return unsub;
  }, [isSpeechSupported]);

  const currentFarsiEngine = settings.farsiTtsEngine || farsiOfflineTts.getActiveEngine();
  const currentTinyAvaVoice: TinyAvaVoiceId = settings.tinyAvaVoice || farsiOfflineTts.getTinyAvaVoice();
  const cachedTinyAvaVoices = tinyAvaCache.cachedVoices || (tinyAvaCache.isOfflineReady ? ['parisa'] : []);
  const isSelectedTinyAvaVoiceCached = cachedTinyAvaVoices.includes(currentTinyAvaVoice);
  const currentKokoroVoice: KokoroVoiceId = settings.kokoroVoice || farsiOfflineTts.getKokoroVoice();
  const currentKittenVoice: KittenVoiceId = settings.kittenVoice || farsiOfflineTts.getKittenVoice();
  const currentKittenModelSize: KittenModelSize =
    settings.kittenModelSize && isKittenModelSize(settings.kittenModelSize)
      ? settings.kittenModelSize
      : farsiOfflineTts.getKittenModelSize();
  const currentKittenSpec = KITTEN_MODEL_CATALOG[currentKittenModelSize];
  const cachedKittenModels = kittenCache.cachedModels || (kittenCache.isOfflineReady ? [kittenCache.modelSize] : []);
  const isSelectedKittenModelCached =
    (kittenCache.modelSize === currentKittenModelSize && kittenCache.isOfflineReady) ||
    cachedKittenModels.includes(currentKittenModelSize);
  const currentEnglishEngine: 'system' | 'kokoro' | 'kitten' | 'custom' =
    settings.englishTtsEngine ||
    (settings.speechVoiceURI === 'english-custom' || settings.speechVoiceURI === 'custom-endpoint'
      ? 'custom'
      : settings.speechVoiceURI === 'kitten' || settings.speechVoiceURI?.startsWith('kitten-')
        ? 'kitten'
        : settings.speechVoiceURI === 'kokoro' || settings.speechVoiceURI?.startsWith('kokoro-')
          ? 'kokoro'
          : 'system');

  // English Custom Endpoint Handlers
  const handleSaveEnglishCustomConfig = async () => {
    const result = await saveCustomTtsConfig(
      { ...englishCustomConfig, apiKey: englishCustomKeyInput.trim() },
      'english'
    );
    if (result.valid === true) {
      setEnglishCustomConfig(result.config);
      setEnglishCustomKeyInput(result.config.apiKey);
      onUpdateSettings({ speechVoiceURI: 'english-custom' });
      setEnglishTtsNotice('English Custom TTS endpoint saved and selected.');
      setTimeout(() => setEnglishTtsNotice(null), 3500);
    } else {
      setEnglishTtsNotice(result.error);
    }
  };

  const handleTestEnglishCustomEndpoint = async () => {
    setIsEnglishCustomTesting(true);
    setEnglishTtsNotice('Testing English custom endpoint connection...');
    try {
      const result = await saveCustomTtsConfig(
        { ...englishCustomConfig, apiKey: englishCustomKeyInput.trim() },
        'english'
      );
      if (result.valid === false) {
        setEnglishTtsNotice(result.error);
        setIsEnglishCustomTesting(false);
        return;
      }
      setEnglishCustomConfig(result.config);
      await farsiOfflineTts.preview(
        'custom',
        1.0,
        settings.speechPitch || 1.0,
        settings.speechVolume,
        (fallbackReason) => {
          setEnglishTtsNotice(`Fallback notice: ${fallbackReason}`);
        },
        'English Custom TTS endpoint connected successfully! Audio narration is ready for reading.'
      );
      setEnglishTtsNotice('English Custom TTS endpoint test succeeded.');
      setTimeout(() => setEnglishTtsNotice(null), 4000);
    } catch (err: any) {
      setEnglishTtsNotice(`English Custom TTS error: ${err?.message || 'Connection failed'}`);
    } finally {
      setTimeout(() => setIsEnglishCustomTesting(false), 2600);
    }
  };

  const handleClearEnglishCustomConfig = async () => {
    await clearCustomTtsConfig('english');
    setEnglishCustomConfig(DEFAULT_CUSTOM_TTS_CONFIG);
    setEnglishCustomKeyInput('');
    setEnglishTtsNotice('English Custom TTS endpoint cleared.');
    setTimeout(() => setEnglishTtsNotice(null), 3000);
  };

  // Kokoro-82M & KittenTTS v0.8 (English-only Local Neural ONNX) Handlers
  const handleSelectEnglishEngine = (engine: 'system' | 'kokoro' | 'kitten' | 'custom') => {
    if (currentEnglishEngine === 'kitten' && engine !== 'kitten') {
      void farsiOfflineTts.releaseKittenSession();
    }

    if (engine === 'kitten') {
      farsiOfflineTts.setKittenVoice(currentKittenVoice);
      farsiOfflineTts.setKittenModelSize(currentKittenModelSize);
      onUpdateSettings({
        englishTtsEngine: 'kitten',
        kittenVoice: currentKittenVoice,
        kittenModelSize: currentKittenModelSize,
        speechVoiceURI: `kitten-${currentKittenVoice}`,
      });
      if (!isSelectedKittenModelCached) {
        setEnglishTtsNotice(
          `KittenTTS ${currentKittenSpec.shortLabel} (${currentKittenSpec.sizeLabel}) not yet cached. Download once for 100% offline English playback, or play to lazy-fetch with System Voice fallback.`
        );
      } else {
        setEnglishTtsNotice(null);
      }
    } else if (engine === 'kokoro') {
      farsiOfflineTts.setKokoroVoice(currentKokoroVoice);
      onUpdateSettings({
        englishTtsEngine: 'kokoro',
        kokoroVoice: currentKokoroVoice,
        speechVoiceURI: `kokoro-${currentKokoroVoice}`,
      });
      if (!kokoroCache.isOfflineReady) {
        setEnglishTtsNotice(
          'Kokoro-82M (q8, ~92 MB) not yet cached. Download once for 100% offline English playback, or play to lazy-fetch with System Voice fallback.'
        );
      } else {
        setEnglishTtsNotice(null);
      }
    } else if (engine === 'custom') {
      onUpdateSettings({
        englishTtsEngine: 'custom',
        speechVoiceURI: 'english-custom',
      });
      setEnglishTtsNotice('English Custom TTS endpoint selected. Configure your OpenAI-compatible server below.');
    } else {
      const nextVoiceURI =
        settings.speechVoiceURI?.startsWith('kokoro-') ||
        settings.speechVoiceURI === 'kokoro' ||
        settings.speechVoiceURI?.startsWith('kitten-') ||
        settings.speechVoiceURI === 'kitten' ||
        settings.speechVoiceURI === 'english-custom' ||
        settings.speechVoiceURI === 'custom-endpoint'
          ? ''
          : settings.speechVoiceURI;
      onUpdateSettings({
        englishTtsEngine: 'system',
        speechVoiceURI: nextVoiceURI,
      });
      setEnglishTtsNotice(null);
    }
  };

  const handleSelectKokoroVoice = (voice: KokoroVoiceId) => {
    farsiOfflineTts.setKokoroVoice(voice);
    onUpdateSettings({
      englishTtsEngine: 'kokoro',
      kokoroVoice: voice,
      speechVoiceURI: `kokoro-${voice}`,
    });
  };

  const handleDownloadKokoro = async () => {
    setEnglishTtsNotice('Downloading Kokoro-82M (q8 ONNX, ~92 MB) to browser cache...');
    const ok = await farsiOfflineTts.downloadKokoroModel();
    if (ok) {
      setEnglishTtsNotice('Kokoro-82M (q8) cached and ready 100% offline for English.');
      setTimeout(() => setEnglishTtsNotice(null), 5000);
    } else {
      setEnglishTtsNotice('Kokoro-82M download failed. Browser System Voice fallback remains active.');
    }
  };

  const handleClearKokoroCache = async () => {
    await farsiOfflineTts.clearKokoroCache();
    setEnglishTtsNotice('Cached Kokoro-82M models cleared.');
    setTimeout(() => setEnglishTtsNotice(null), 3000);
  };

  const handleTestKokoroTts = async () => {
    setIsKokoroPreviewPlaying(true);
    try {
      await farsiOfflineTts.preview(
        'kokoro',
        1.0,
        settings.speechPitch || 1.0,
        settings.speechVolume,
        (fallbackReason) => {
          setEnglishTtsNotice(fallbackReason);
        },
        undefined,
        currentKokoroVoice
      );
    } catch (err: any) {
      setEnglishTtsNotice(`Kokoro-82M error: ${err?.message || 'Synthesis failed'}`);
    } finally {
      setTimeout(() => setIsKokoroPreviewPlaying(false), 2800);
    }
  };

  const handleSelectKittenVoice = (voice: KittenVoiceId) => {
    farsiOfflineTts.setKittenVoice(voice);
    onUpdateSettings({
      englishTtsEngine: 'kitten',
      kittenVoice: voice,
      kittenModelSize: currentKittenModelSize,
      speechVoiceURI: `kitten-${voice}`,
    });
  };

  const handleSelectKittenModelSize = (size: KittenModelSize) => {
    farsiOfflineTts.setKittenModelSize(size);
    onUpdateSettings({
      englishTtsEngine: 'kitten',
      kittenModelSize: size,
      kittenVoice: currentKittenVoice,
      speechVoiceURI: `kitten-${currentKittenVoice}`,
    });
    const spec = KITTEN_MODEL_CATALOG[size];
    if (!cachedKittenModels.includes(size)) {
      setEnglishTtsNotice(
        `Switched to KittenTTS ${spec.shortLabel} (${spec.sizeLabel}). Download once to cache offline.`
      );
    } else {
      setEnglishTtsNotice(null);
    }
  };

  const handleDownloadKitten = async () => {
    setEnglishTtsNotice(
      `Downloading KittenTTS ${currentKittenSpec.shortLabel} (${currentKittenSpec.sizeLabel}) to browser cache...`
    );
    const ok = await farsiOfflineTts.downloadKittenModel(undefined, currentKittenModelSize);
    if (ok) {
      setEnglishTtsNotice(
        `KittenTTS ${currentKittenSpec.shortLabel} cached and ready 100% offline for English.`
      );
      setTimeout(() => setEnglishTtsNotice(null), 5000);
    } else {
      setEnglishTtsNotice('KittenTTS download failed. Browser System Voice fallback remains active.');
    }
  };

  const handleClearKittenCache = async () => {
    await farsiOfflineTts.clearKittenCache();
    setEnglishTtsNotice('Cached KittenTTS models cleared.');
    setTimeout(() => setEnglishTtsNotice(null), 3000);
  };

  const handleTestKittenTts = async () => {
    setIsKittenPreviewPlaying(true);
    try {
      await farsiOfflineTts.preview(
        'kitten',
        1.0,
        settings.speechPitch || 1.0,
        settings.speechVolume,
        (fallbackReason) => {
          setEnglishTtsNotice(fallbackReason);
        },
        undefined,
        currentKittenVoice,
        currentKittenModelSize
      );
    } catch (err: any) {
      setEnglishTtsNotice(`KittenTTS error: ${err?.message || 'Synthesis failed'}`);
    } finally {
      setTimeout(() => setIsKittenPreviewPlaying(false), 2800);
    }
  };

  // Farsi Engine & Custom Endpoint Handlers
  const handleSelectFarsiEngine = (engine: FarsiTtsEngineType) => {
    farsiOfflineTts.setEngine(engine);
    const voiceURI =
      engine === 'tiny-ava'
        ? 'farsi-tiny-ava'
        : engine === 'piper'
          ? 'farsi-piper-neural'
          : engine === 'espeak'
            ? 'farsi-espeak-wasm'
            : 'farsi-custom';
    onUpdateSettings({
      farsiTtsEngine: engine,
      speechVoiceURI: voiceURI,
      ...(engine === 'tiny-ava' ? { tinyAvaVoice: currentTinyAvaVoice } : {}),
    });
    if (engine === 'tiny-ava' && !isSelectedTinyAvaVoiceCached) {
      setFarsiTtsNotice(
        currentTinyAvaVoice === 'parisa'
          ? 'tiny-ava (Parisa) not yet cached (~29 MB one-time download for G2P + Parisa). Playback will lazy-download or fall back to Piper / eSpeak NG.'
          : `tiny-ava (${currentTinyAvaVoice}) voice ONNX not yet cached (~38 MB). Download or play to lazy-fetch, or Piper / eSpeak NG fallback will be used.`
      );
    } else if (engine === 'piper' && !piperCache.isOfflineReady) {
      setFarsiTtsNotice(
        'Piper neural model not yet cached. It will automatically fall back to eSpeak NG WASM until downloaded.'
      );
    } else if (engine === 'custom') {
      setFarsiTtsNotice('Farsi custom endpoint selected. Configure and test your Persian model below.');
    } else {
      setFarsiTtsNotice(null);
    }
  };

  const handleSelectTinyAvaVoice = async (voice: TinyAvaVoiceId) => {
    farsiOfflineTts.setTinyAvaVoice(voice);
    onUpdateSettings({
      farsiTtsEngine: 'tiny-ava',
      tinyAvaVoice: voice,
      speechVoiceURI: `farsi-tiny-ava-${voice}`,
    });

    const voiceAlreadyCached = cachedTinyAvaVoices.includes(voice);
    if (!voiceAlreadyCached && tinyAvaCache.isOfflineReady && tinyAvaCache.status !== 'downloading') {
      setFarsiTtsNotice(`Downloading ${voice} voice ONNX model on demand...`);
      const ok = await farsiOfflineTts.downloadTinyAvaModel(undefined, voice);
      if (ok) {
        setFarsiTtsNotice(`tiny-ava (${voice}) cached and ready offline.`);
        setTimeout(() => setFarsiTtsNotice(null), 4000);
      } else {
        setFarsiTtsNotice(`Could not download ${voice} voice model. Falling back to Piper / eSpeak NG if unavailable.`);
      }
    }
  };

  const handleSaveFarsiCustomConfig = async () => {
    const result = await saveCustomTtsConfig(
      { ...farsiCustomConfig, apiKey: farsiCustomKeyInput.trim() },
      'farsi'
    );
    if (result.valid === true) {
      setFarsiCustomConfig(result.config);
      setFarsiCustomKeyInput(result.config.apiKey);
      onUpdateSettings({ farsiTtsEngine: 'custom', speechVoiceURI: 'farsi-custom' });
      setFarsiTtsNotice('تنظیمات موتور سفارشی فارسی ذخیره و انتخاب شد.');
      setTimeout(() => setFarsiTtsNotice(null), 3500);
    } else {
      setFarsiTtsNotice(result.error);
    }
  };

  const handleTestFarsiCustomEndpoint = async () => {
    setIsFarsiCustomTesting(true);
    setFarsiTtsNotice('در حال آزمایش اتصال به سرور سفارشی فارسی...');
    try {
      const result = await saveCustomTtsConfig(
        { ...farsiCustomConfig, apiKey: farsiCustomKeyInput.trim() },
        'farsi'
      );
      if (result.valid === false) {
        setFarsiTtsNotice(result.error);
        setIsFarsiCustomTesting(false);
        return;
      }
      setFarsiCustomConfig(result.config);
      await farsiOfflineTts.preview(
        'custom',
        settings.farsiTtsSpeed || 1.0,
        settings.farsiTtsPitch || 1.0,
        settings.speechVolume,
        (fallbackReason) => {
          setFarsiTtsNotice(`پیام فال‌بک: ${fallbackReason}`);
        },
        'ارتباط با مدل اختصاصی گفتار فارسی با موفقیت برقرار شد. خوانش ریتمیک آماده است.'
      );
      setFarsiTtsNotice('تست اتصال به موتور سفارشی فارسی موفقیت‌آمیز بود.');
      setTimeout(() => setFarsiTtsNotice(null), 4000);
    } catch (err: any) {
      setFarsiTtsNotice(`خطای موتور سفارشی فارسی: ${err?.message || 'عدم برقراری ارتباط'}`);
    } finally {
      setTimeout(() => setIsFarsiCustomTesting(false), 2600);
    }
  };

  const handleClearFarsiCustomConfig = async () => {
    await clearCustomTtsConfig('farsi');
    setFarsiCustomConfig(DEFAULT_CUSTOM_TTS_CONFIG);
    setFarsiCustomKeyInput('');
    setFarsiTtsNotice('تنظیمات موتور اختصاصی فارسی پاک شد.');
    setTimeout(() => setFarsiTtsNotice(null), 3000);
  };

  const handleDownloadPiper = async () => {
    setFarsiTtsNotice('Downloading Piper Farsi model to offline IndexedDB cache...');
    const success = await farsiOfflineTts.downloadPiperModel();
    if (success) {
      setFarsiTtsNotice('Piper Neural Farsi model cached in IndexedDB and ready offline.');
      setTimeout(() => setFarsiTtsNotice(null), 5000);
    } else {
      setFarsiTtsNotice('Model download failed. Fallback to eSpeak NG WASM is active.');
    }
  };

  const handleClearPiperCache = async () => {
    await farsiOfflineTts.clearPiperCache();
    setFarsiTtsNotice('Piper offline cache cleared.');
    setTimeout(() => setFarsiTtsNotice(null), 3000);
  };

  const handleDownloadTinyAva = async (voiceOverride?: TinyAvaVoiceId) => {
    const targetVoice = voiceOverride || currentTinyAvaVoice;
    const sizeLabel = targetVoice === 'parisa' ? '~29 MB' : '~38 MB';
    setFarsiTtsNotice(`Downloading tiny-ava (${targetVoice}, ${sizeLabel}) to offline model cache...`);
    const success = await farsiOfflineTts.downloadTinyAvaModel(undefined, targetVoice);
    if (success) {
      setFarsiTtsNotice(`tiny-ava (${targetVoice}) cached and ready 100% offline.`);
      setTimeout(() => setFarsiTtsNotice(null), 5000);
    } else {
      setFarsiTtsNotice('tiny-ava download failed. Graceful fallback to Piper / eSpeak NG remains active.');
    }
  };

  const handleClearTinyAvaCache = async () => {
    await farsiOfflineTts.clearTinyAvaCache();
    setFarsiTtsNotice('Cached tiny-ava models cleared.');
    setTimeout(() => setFarsiTtsNotice(null), 3000);
  };

  const handleTestFarsiOfflineTts = async () => {
    setIsFarsiPreviewPlaying(true);
    try {
      await farsiOfflineTts.preview(
        currentFarsiEngine,
        settings.farsiTtsSpeed || 1.0,
        settings.farsiTtsPitch || 1.0,
        settings.speechVolume,
        (fallbackReason) => {
          setFarsiTtsNotice(fallbackReason);
        },
        undefined,
        currentFarsiEngine === 'tiny-ava' ? currentTinyAvaVoice : undefined
      );
    } catch (err: any) {
      setFarsiTtsNotice(`Error: ${err?.message || 'Synthesis failed'}`);
    } finally {
      setTimeout(() => setIsFarsiPreviewPlaying(false), 2600);
    }
  };

  const handlePreviewVoice = () => {
    if (!isSpeechSupported) return;
    setIsPreviewPlaying(true);
    speechNarrator.previewVoice(
      settings.speechVoiceURI || '',
      settings.speechPitch || 1.0,
      1.0,
      settings.speechVolume
    );
    setTimeout(() => {
      setIsPreviewPlaying(false);
    }, 2800);
  };

  const dismissEnglishTtsNotice = () => {
    setEnglishTtsNotice(null);
    farsiOfflineTts.clearStatusNotice();
  };

  const dismissFarsiTtsNotice = () => {
    setFarsiTtsNotice(null);
    farsiOfflineTts.clearStatusNotice();
  };

  return {
    availableVoices,
    isPreviewPlaying,
    isSpeechSupported,
    selectedTtsLang,
    setSelectedTtsLang,
    englishCustomConfig,
    setEnglishCustomConfig,
    englishCustomKeyInput,
    setEnglishCustomKeyInput,
    isEnglishCustomTesting,
    englishTtsNotice,
    dismissEnglishTtsNotice,
    kokoroCache,
    isKokoroPreviewPlaying,
    kittenCache,
    isKittenPreviewPlaying,
    piperCache,
    tinyAvaCache,
    isFarsiPreviewPlaying,
    farsiTtsNotice,
    dismissFarsiTtsNotice,
    farsiCustomConfig,
    setFarsiCustomConfig,
    farsiCustomKeyInput,
    setFarsiCustomKeyInput,
    isFarsiCustomTesting,
    currentFarsiEngine,
    currentTinyAvaVoice,
    cachedTinyAvaVoices,
    isSelectedTinyAvaVoiceCached,
    currentKokoroVoice,
    currentKittenVoice,
    currentKittenModelSize,
    currentKittenSpec,
    cachedKittenModels,
    isSelectedKittenModelCached,
    currentEnglishEngine,
    handleSaveEnglishCustomConfig,
    handleTestEnglishCustomEndpoint,
    handleClearEnglishCustomConfig,
    handleSelectEnglishEngine,
    handleSelectKokoroVoice,
    handleDownloadKokoro,
    handleClearKokoroCache,
    handleTestKokoroTts,
    handleSelectKittenVoice,
    handleSelectKittenModelSize,
    handleDownloadKitten,
    handleClearKittenCache,
    handleTestKittenTts,
    handleSelectFarsiEngine,
    handleSelectTinyAvaVoice,
    handleSaveFarsiCustomConfig,
    handleTestFarsiCustomEndpoint,
    handleClearFarsiCustomConfig,
    handleDownloadPiper,
    handleClearPiperCache,
    handleDownloadTinyAva,
    handleClearTinyAvaCache,
    handleTestFarsiOfflineTts,
    handlePreviewVoice,
  };
}

export type UseTtsSettingsReturn = ReturnType<typeof useTtsSettings>;
