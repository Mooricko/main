import React from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Cpu,
  Download,
  Headphones,
  Layers,
  Play,
  Sparkles,
  Trash2,
  X,
} from 'lucide-react';
import { UseTtsSettingsReturn } from '../../hooks/useTtsSettings';
import { farsiOfflineTts } from '../../services/tts/farsiOfflineTTS';
import { isKittenVoice, isKokoroVoice } from '../../services/tts/types';
import { KOKORO_VOICE_CATALOG } from '../../services/tts/kokoroEngine';
import { KITTEN_MODEL_LIST, KITTEN_VOICE_CATALOG } from '../../services/tts/kittenEngine';
import { SettingsSectionSharedProps } from './types';

interface EnglishTtsPanelProps extends Pick<
  SettingsSectionSharedProps,
  'settings' | 'onUpdateSettings' | 'theme' | 'inputFieldClass'
> {
  tts: UseTtsSettingsReturn;
}

export const EnglishTtsPanel: React.FC<EnglishTtsPanelProps> = ({
  settings,
  onUpdateSettings,
  theme,
  inputFieldClass,
  tts,
}) => {
  const {
    availableVoices,
    isPreviewPlaying,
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
    handlePreviewVoice,
  } = tts;

  const otherVoices = availableVoices.filter(
    (v) =>
      !v.isCustom &&
      !v.isKokoro &&
      !v.isKitten &&
      v.voiceURI !== 'custom-endpoint' &&
      v.voiceURI !== 'farsi-custom' &&
      v.voiceURI !== 'english-custom' &&
      !v.isFarsi &&
      !v.lang.startsWith('fa') &&
      !v.voiceURI.startsWith('farsi-') &&
      !v.voiceURI.startsWith('kokoro-') &&
      !v.voiceURI.startsWith('kitten-')
  );

  return (
    <div className="space-y-4">
      {/* 4-Way English Speech Engine Selector */}
      <div className="space-y-2">
        <div className="flex items-center justify-between text-xs">
          <span className={`font-semibold ${theme.textPrimary} flex items-center gap-1.5`}>
            <Cpu className="w-3.5 h-3.5 text-blue-500" />
            English Speech Engine
          </span>
          <span className={`text-[10px] font-mono ${theme.textMuted}`}>
            Farsi stays on Farsi engines
          </span>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button
            id="english-engine-system-btn"
            type="button"
            onClick={() => handleSelectEnglishEngine('system')}
            className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
              currentEnglishEngine === 'system'
                ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/30'
                : `${theme.borderClass} ${theme.inputBg} hover:border-slate-500/40`
            }`}
          >
            <div className="flex items-center justify-between gap-1 mb-0.5">
              <span className={`text-xs font-semibold ${theme.textPrimary} truncate`}>System Voice</span>
              {currentEnglishEngine === 'system' && <CheckCircle2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />}
            </div>
            <p className={`text-[10px] ${theme.textMuted} leading-tight`}>Built-in browser</p>
          </button>

          <button
            id="english-engine-kitten-btn"
            type="button"
            onClick={() => handleSelectEnglishEngine('kitten')}
            className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
              currentEnglishEngine === 'kitten'
                ? 'border-emerald-500 bg-emerald-500/10 ring-1 ring-emerald-500/30'
                : `${theme.borderClass} ${theme.inputBg} hover:border-slate-500/40`
            }`}
          >
            <div className="flex items-center justify-between gap-1 mb-0.5">
              <span className={`text-xs font-semibold ${theme.textPrimary} flex items-center gap-1 truncate`}>
                <Sparkles className="w-3 h-3 text-emerald-500 shrink-0" />
                <span className="truncate">KittenTTS v0.8</span>
              </span>
              {currentEnglishEngine === 'kitten' && <CheckCircle2 className="w-3.5 h-3.5 text-emerald-500 shrink-0" />}
            </div>
            <p className={`text-[10px] ${theme.textMuted} leading-tight`}>Local ONNX (~25–80 MB)</p>
          </button>

          <button
            id="english-engine-kokoro-btn"
            type="button"
            onClick={() => handleSelectEnglishEngine('kokoro')}
            className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
              currentEnglishEngine === 'kokoro'
                ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/30'
                : `${theme.borderClass} ${theme.inputBg} hover:border-slate-500/40`
            }`}
          >
            <div className="flex items-center justify-between gap-1 mb-0.5">
              <span className={`text-xs font-semibold ${theme.textPrimary} flex items-center gap-1 truncate`}>
                <Sparkles className="w-3 h-3 text-blue-500 shrink-0" />
                <span className="truncate">Kokoro-82M</span>
              </span>
              {currentEnglishEngine === 'kokoro' && <CheckCircle2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />}
            </div>
            <p className={`text-[10px] ${theme.textMuted} leading-tight`}>Local q8 (~92 MB)</p>
          </button>

          <button
            id="english-engine-custom-btn"
            type="button"
            onClick={() => handleSelectEnglishEngine('custom')}
            className={`p-2 rounded-xl border text-left transition-all cursor-pointer ${
              currentEnglishEngine === 'custom'
                ? 'border-blue-500 bg-blue-500/10 ring-1 ring-blue-500/30'
                : `${theme.borderClass} ${theme.inputBg} hover:border-slate-500/40`
            }`}
          >
            <div className="flex items-center justify-between gap-1 mb-0.5">
              <span className={`text-xs font-semibold ${theme.textPrimary} truncate`}>Custom API</span>
              {currentEnglishEngine === 'custom' && <CheckCircle2 className="w-3.5 h-3.5 text-blue-500 shrink-0" />}
            </div>
            <p className={`text-[10px] ${theme.textMuted} leading-tight`}>OpenAI / BYO</p>
          </button>
        </div>
      </div>

      {/* KittenTTS v0.8 Local Neural Panel (English Only) */}
      {currentEnglishEngine === 'kitten' && (
        <div className={`p-3 rounded-xl border ${theme.borderClass} ${theme.inputBg} space-y-3`}>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className={`font-semibold ${theme.textPrimary}`}>
                KittenTTS Model Size
              </span>
              <span className={`text-[10px] font-mono ${theme.textMuted}`}>
                24 kHz ONNX · EN only
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {KITTEN_MODEL_LIST.map((m) => {
                const isSelected = currentKittenModelSize === m.id;
                const isCached = cachedKittenModels.includes(m.id);
                return (
                  <button
                    key={m.id}
                    id={`kitten-model-${m.id}-btn`}
                    type="button"
                    onClick={() => handleSelectKittenModelSize(m.id)}
                    className={`px-2.5 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400'
                        : `${theme.borderClass} ${theme.accentSurface} ${theme.textMuted} hover:border-slate-500/40`
                    }`}
                  >
                    <div className={`text-xs font-semibold flex items-center justify-between gap-1 ${isSelected ? 'text-emerald-400' : theme.textPrimary}`}>
                      <span className="truncate">{m.shortLabel}</span>
                      <span className="text-[10px] font-mono opacity-80 shrink-0">{m.sizeLabel}</span>
                    </div>
                    <div className={`text-[10px] ${theme.textMuted} truncate flex items-center justify-between gap-1`}>
                      <span className="truncate">{m.quantization === 'fp32' ? 'FP32 · WebGPU/WASM' : 'int8 · WASM'}</span>
                      {isCached && <span className="text-emerald-500 font-medium shrink-0">Cached</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className={`font-semibold ${theme.textPrimary}`}>
                KittenTTS English Voice (8 Presets)
              </span>
              <span className={`text-[10px] font-mono ${theme.textMuted}`}>
                eSpeak-NG G2P
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {KITTEN_VOICE_CATALOG.map((v) => {
                const isSelected = currentKittenVoice === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleSelectKittenVoice(v.id)}
                    className={`px-2.5 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-emerald-500 bg-emerald-500/10 text-emerald-400'
                        : `${theme.borderClass} ${theme.accentSurface} ${theme.textMuted} hover:border-slate-500/40`
                    }`}
                  >
                    <div className={`text-xs font-semibold flex items-center justify-between gap-1 ${isSelected ? 'text-emerald-400' : theme.textPrimary}`}>
                      <span className="truncate">{v.id}</span>
                      <span className="text-[10px] font-mono opacity-80 shrink-0">{v.gender}</span>
                    </div>
                    <div className={`text-[10px] ${theme.textMuted} truncate`}>
                      {v.description}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
            <span className={`font-semibold ${theme.textPrimary} flex items-center gap-1.5`}>
              <Layers className="w-3.5 h-3.5 text-emerald-400" />
              KittenTTS Model Cache
            </span>

            {kittenCache.status === 'downloading' ? (
              <span className="flex items-center gap-1 text-[11px] font-mono tabular-nums font-medium text-amber-500">
                <Activity className="w-3 h-3 animate-spin" />
                {kittenCache.loadedBytes && kittenCache.totalBytes
                  ? `${(kittenCache.loadedBytes / (1024 * 1024)).toFixed(1)} / ${(kittenCache.totalBytes / (1024 * 1024)).toFixed(1)} MB (${kittenCache.downloadProgress}%)`
                  : `${kittenCache.downloadProgress}%`}
              </span>
            ) : isSelectedKittenModelCached ? (
              <span className="text-[11px] font-medium text-emerald-500">
                Cached offline{kittenCache.sizeBytes > 0 ? ` (${(kittenCache.sizeBytes / (1024 * 1024)).toFixed(1)} MB)` : ''}
              </span>
            ) : (
              <span className={`text-[11px] ${theme.textMuted}`}>
                One-time download ({currentKittenSpec.sizeLabel})
              </span>
            )}
          </div>

          {kittenCache.status === 'downloading' && (
            <div className="space-y-1">
              <div className={`w-full ${theme.sliderTrack} h-1.5 rounded-full overflow-hidden`}>
                <div
                  className="bg-emerald-500 h-full transition-all duration-300"
                  style={{ width: `${kittenCache.downloadProgress}%` }}
                />
              </div>
              {kittenCache.statusDetail && (
                <div className={`text-[10px] font-mono ${theme.textMuted}`}>{kittenCache.statusDetail}</div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              {!isSelectedKittenModelCached && (
                <button
                  id="download-kitten-btn"
                  type="button"
                  onClick={handleDownloadKitten}
                  disabled={kittenCache.status === 'downloading'}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {kittenCache.status === 'downloading'
                      ? `Downloading (${kittenCache.downloadProgress}%)...`
                      : `Download ${currentKittenSpec.shortLabel} (${currentKittenSpec.sizeLabel})`}
                  </span>
                </button>
              )}

              {(isSelectedKittenModelCached || cachedKittenModels.length > 0) && (
                <button
                  id="clear-kitten-cache-btn"
                  type="button"
                  onClick={handleClearKittenCache}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border ${theme.borderClass} text-xs ${theme.textMuted} hover:text-red-500 transition-colors cursor-pointer`}
                  title="Clear cached KittenTTS model weights from browser storage"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear cached models</span>
                </button>
              )}
            </div>

            <button
              id="test-kitten-btn"
              type="button"
              onClick={handleTestKittenTts}
              disabled={isKittenPreviewPlaying}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>{isKittenPreviewPlaying ? 'Speaking...' : 'Test Kitten Voice'}</span>
            </button>
          </div>

          {englishTtsNotice && (
            <div
              role="status"
              aria-live="polite"
              className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-500 text-[11px] flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{englishTtsNotice}</span>
              </div>
              <button
                type="button"
                onClick={dismissEnglishTtsNotice}
                aria-label="Dismiss English TTS notice"
                className="opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <p className={`text-[10px] ${theme.textMuted} leading-relaxed`}>
            Powered by{' '}
            <a
              href="https://huggingface.co/onnx-community/KittenTTS-Micro-v0.8-ONNX"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-emerald-400 transition-colors"
            >
              KittenTTS (KittenML / onnx-community)
            </a>{' '}
            · Apache-2.0
          </p>
        </div>
      )}

      {/* Kokoro-82M Local Neural Panel (English Only) */}
      {currentEnglishEngine === 'kokoro' && (
        <div className={`p-3 rounded-xl border ${theme.borderClass} ${theme.inputBg} space-y-3`}>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className={`font-semibold ${theme.textPrimary}`}>
                Kokoro-82M English Voice
              </span>
              <span className={`text-[10px] font-mono ${theme.textMuted}`}>
                24 kHz ONNX q8 · EN only
              </span>
            </div>
            <div className="grid grid-cols-2 gap-1.5">
              {KOKORO_VOICE_CATALOG.map((v) => {
                const isSelected = currentKokoroVoice === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={() => handleSelectKokoroVoice(v.id)}
                    className={`px-2.5 py-1.5 rounded-lg border text-left transition-all cursor-pointer ${
                      isSelected
                        ? 'border-blue-500 bg-blue-500/10 text-blue-400'
                        : `${theme.borderClass} ${theme.accentSurface} ${theme.textMuted} hover:border-slate-500/40`
                    }`}
                  >
                    <div className={`text-xs font-semibold flex items-center justify-between gap-1 ${isSelected ? 'text-blue-400' : theme.textPrimary}`}>
                      <span className="truncate">{v.label}</span>
                      <span className="text-[10px] font-mono opacity-80 shrink-0">{v.accent}</span>
                    </div>
                    <div className={`text-[10px] ${theme.textMuted} truncate`}>
                      {v.gender} · {v.id}
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
            <span className={`font-semibold ${theme.textPrimary} flex items-center gap-1.5`}>
              <Layers className="w-3.5 h-3.5 text-blue-400" />
              Kokoro-82M Model Cache
            </span>

            {kokoroCache.status === 'downloading' ? (
              <span className="flex items-center gap-1 text-[11px] font-mono tabular-nums font-medium text-amber-500">
                <Activity className="w-3 h-3 animate-spin" />
                {kokoroCache.loadedBytes && kokoroCache.totalBytes
                  ? `${(kokoroCache.loadedBytes / (1024 * 1024)).toFixed(1)} / ${(kokoroCache.totalBytes / (1024 * 1024)).toFixed(1)} MB (${kokoroCache.downloadProgress}%)`
                  : `${kokoroCache.downloadProgress}%`}
              </span>
            ) : kokoroCache.isOfflineReady ? (
              <span className="text-[11px] font-medium text-emerald-500">
                Cached offline{kokoroCache.sizeBytes > 0 ? ` (${(kokoroCache.sizeBytes / (1024 * 1024)).toFixed(1)} MB)` : ''}
              </span>
            ) : (
              <span className={`text-[11px] ${theme.textMuted}`}>
                One-time download (~92 MB q8 ONNX)
              </span>
            )}
          </div>

          {kokoroCache.status === 'downloading' && (
            <div className="space-y-1">
              <div className={`w-full ${theme.sliderTrack} h-1.5 rounded-full overflow-hidden`}>
                <div
                  className="bg-blue-500 h-full transition-all duration-300"
                  style={{ width: `${kokoroCache.downloadProgress}%` }}
                />
              </div>
              {kokoroCache.statusDetail && (
                <div className={`text-[10px] font-mono ${theme.textMuted}`}>{kokoroCache.statusDetail}</div>
              )}
            </div>
          )}

          <div className="flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-2 flex-wrap">
              {!kokoroCache.isOfflineReady && (
                <button
                  id="download-kokoro-btn"
                  type="button"
                  onClick={handleDownloadKokoro}
                  disabled={kokoroCache.status === 'downloading'}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {kokoroCache.status === 'downloading'
                      ? `Downloading (${kokoroCache.downloadProgress}%)...`
                      : 'Download Kokoro-82M (~92 MB)'}
                  </span>
                </button>
              )}

              {kokoroCache.isOfflineReady && (
                <button
                  id="clear-kokoro-cache-btn"
                  type="button"
                  onClick={handleClearKokoroCache}
                  className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border ${theme.borderClass} text-xs ${theme.textMuted} hover:text-red-500 transition-colors cursor-pointer`}
                  title="Clear cached Kokoro-82M model weights from browser storage"
                >
                  <Trash2 className="w-3 h-3" />
                  <span>Clear cached models</span>
                </button>
              )}
            </div>

            <button
              id="test-kokoro-btn"
              type="button"
              onClick={handleTestKokoroTts}
              disabled={isKokoroPreviewPlaying}
              className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>{isKokoroPreviewPlaying ? 'Speaking...' : 'Test Kokoro Voice'}</span>
            </button>
          </div>

          {englishTtsNotice && (
            <div
              role="status"
              aria-live="polite"
              className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-500 text-[11px] flex items-center justify-between gap-2"
            >
              <div className="flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{englishTtsNotice}</span>
              </div>
              <button
                type="button"
                onClick={dismissEnglishTtsNotice}
                aria-label="Dismiss English TTS notice"
                className="opacity-70 hover:opacity-100 shrink-0 cursor-pointer"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          <p className={`text-[10px] ${theme.textMuted} leading-relaxed`}>
            Powered by{' '}
            <a
              href="https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX"
              target="_blank"
              rel="noopener noreferrer"
              className="underline hover:text-blue-400 transition-colors"
            >
              Kokoro-82M (hexgrad / onnx-community)
            </a>{' '}
            · Apache 2.0
          </p>
        </div>
      )}

      {/* English Voice Provider Select */}
      <div className="space-y-1.5">
        <div className="flex items-center justify-between">
          <label
            htmlFor="speech-voice-select-english"
            className={`text-xs font-semibold ${theme.textPrimary}`}
          >
            English Voice Provider
          </label>
          <button
            id="test-voice-preview-btn"
            type="button"
            onClick={handlePreviewVoice}
            disabled={isPreviewPlaying}
            className="flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-semibold border border-blue-500/30 bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 transition-colors cursor-pointer disabled:opacity-50 whitespace-nowrap"
          >
            <Play className="w-3 h-3 fill-current" />
            <span>{isPreviewPlaying ? 'Speaking...' : 'Test Voice'}</span>
          </button>
        </div>

        <select
          id="speech-voice-select-english"
          value={settings.speechVoiceURI || ''}
          onChange={(e) => {
            const val = e.target.value;
            if (val.startsWith('kitten-')) {
              const suffix = val.slice('kitten-'.length);
              const voiceId = isKittenVoice(suffix) ? suffix : currentKittenVoice;
              farsiOfflineTts.setKittenVoice(voiceId);
              onUpdateSettings({
                englishTtsEngine: 'kitten',
                kittenVoice: voiceId,
                kittenModelSize: currentKittenModelSize,
                speechVoiceURI: val,
              });
            } else if (val.startsWith('kokoro-')) {
              if (currentEnglishEngine === 'kitten') {
                void farsiOfflineTts.releaseKittenSession();
              }
              const suffix = val.slice('kokoro-'.length);
              const voiceId = isKokoroVoice(suffix) ? suffix : currentKokoroVoice;
              farsiOfflineTts.setKokoroVoice(voiceId);
              onUpdateSettings({
                englishTtsEngine: 'kokoro',
                kokoroVoice: voiceId,
                speechVoiceURI: val,
              });
            } else if (val === 'english-custom' || val === 'custom-endpoint') {
              if (currentEnglishEngine === 'kitten') {
                void farsiOfflineTts.releaseKittenSession();
              }
              onUpdateSettings({
                englishTtsEngine: 'custom',
                speechVoiceURI: val,
              });
            } else {
              if (currentEnglishEngine === 'kitten') {
                void farsiOfflineTts.releaseKittenSession();
              }
              onUpdateSettings({
                englishTtsEngine: 'system',
                speechVoiceURI: val,
              });
            }
          }}
          aria-label="Select English Voice"
          className={`w-full p-2.5 rounded-xl border text-xs font-medium ${theme.borderClass} ${theme.inputBg} ${theme.textPrimary} focus:outline-none focus:border-blue-500 transition-colors cursor-pointer`}
        >
          <option value="">Default System Voice (Auto-detect)</option>
          <optgroup label="KittenTTS v0.8 Local Neural (ONNX · 24 kHz)">
            {KITTEN_VOICE_CATALOG.map((v) => (
              <option key={`kitten-${v.id}`} value={`kitten-${v.id}`}>
                KittenTTS — {v.id} ({v.gender})
              </option>
            ))}
          </optgroup>
          <optgroup label="Kokoro-82M Local Neural (ONNX q8 · 24 kHz)">
            {KOKORO_VOICE_CATALOG.map((v) => (
              <option key={`kokoro-${v.id}`} value={`kokoro-${v.id}`}>
                Kokoro-82M — {v.label} ({v.accent}, {v.gender})
              </option>
            ))}
          </optgroup>
          <optgroup label="English Custom Endpoint (BYO Model)">
            <option value="english-custom">
              English Custom Endpoint (/v1/audio/speech)
            </option>
          </optgroup>
          {otherVoices.length > 0 && (
            <optgroup label="English & System Voices">
              {otherVoices.map((v) => (
                <option key={v.voiceURI} value={v.voiceURI}>
                  {v.name} ({v.lang}) — {v.provider}
                </option>
              ))}
            </optgroup>
          )}
        </select>
      </div>

      {/* English Voice Pitch & Volume Sliders */}
      <div className="grid grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="speech-pitch-slider-en" className={`font-medium ${theme.textMuted}`}>
              Pitch
            </label>
            <span className={`font-mono tabular-nums font-semibold ${theme.textPrimary}`}>
              {settings.speechPitch.toFixed(1)}x
            </span>
          </div>
          <input
            id="speech-pitch-slider-en"
            type="range"
            min="0.6"
            max="1.4"
            step="0.1"
            value={settings.speechPitch}
            onChange={(e) => onUpdateSettings({ speechPitch: parseFloat(e.target.value) })}
            className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer ${theme.sliderTrack} accent-blue-500`}
          />
        </div>

        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="speech-volume-slider-en" className={`font-medium ${theme.textMuted}`}>
              Volume
            </label>
            <span className={`font-mono tabular-nums font-semibold ${theme.textPrimary}`}>
              {Math.round(settings.speechVolume * 100)}%
            </span>
          </div>
          <input
            id="speech-volume-slider-en"
            type="range"
            min="0.1"
            max="1"
            step="0.05"
            value={settings.speechVolume}
            onChange={(e) => onUpdateSettings({ speechVolume: parseFloat(e.target.value) })}
            className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer ${theme.sliderTrack} accent-blue-500`}
          />
        </div>
      </div>

      {/* English Custom TTS Endpoint */}
      <div className={`pt-3.5 border-t ${theme.borderClass} space-y-2.5`}>
        <div className="flex items-center justify-between gap-2 text-xs">
          <span className={`font-semibold ${theme.textPrimary} flex items-center gap-1.5`}>
            <Headphones className="w-3.5 h-3.5 text-blue-500" />
            English Custom TTS Endpoint
          </span>
          <span className={`text-[11px] font-mono ${theme.textMuted}`}>OpenAI Compatible</span>
        </div>
        <p className={`text-[11px] ${theme.textMuted} leading-relaxed`}>
          OpenAI-compatible speech endpoint (/v1/audio/speech) for English reading (e.g. OpenAI{' '}
          <code className="font-mono">tts-1</code>, Kokoro <code className="font-mono">af_heart</code>,
          LocalAI).
        </p>
        <div className="space-y-2">
          <div>
            <label className={`block text-[11px] ${theme.textMuted} mb-1`}>
              Base URL / Endpoint
            </label>
            <input
              type="text"
              value={englishCustomConfig.baseUrl}
              onChange={(e) =>
                setEnglishCustomConfig((c) => ({ ...c, baseUrl: e.target.value }))
              }
              placeholder="https://api.openai.com/v1"
              className={inputFieldClass}
            />
          </div>
          <div>
            <label className={`block text-[11px] ${theme.textMuted} mb-1`}>
              API Key (optional for localhost)
            </label>
            <input
              type="password"
              value={englishCustomKeyInput}
              onChange={(e) => setEnglishCustomKeyInput(e.target.value)}
              placeholder="Bearer token or sk-..."
              autoComplete="off"
              className={inputFieldClass}
            />
          </div>
          <div className="grid grid-cols-2 gap-2">
            <div>
              <label className={`block text-[11px] ${theme.textMuted} mb-1`}>Model</label>
              <input
                type="text"
                value={englishCustomConfig.model}
                onChange={(e) =>
                  setEnglishCustomConfig((c) => ({ ...c, model: e.target.value }))
                }
                placeholder="tts-1, kokoro"
                className={inputFieldClass}
              />
            </div>
            <div>
              <label className={`block text-[11px] ${theme.textMuted} mb-1`}>Voice Name</label>
              <input
                type="text"
                value={englishCustomConfig.voice}
                onChange={(e) =>
                  setEnglishCustomConfig((c) => ({ ...c, voice: e.target.value }))
                }
                placeholder="alloy, nova"
                className={inputFieldClass}
              />
            </div>
          </div>
        </div>
        <div className="flex items-center justify-between pt-1 gap-2 flex-wrap">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={handleSaveEnglishCustomConfig}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-blue-600 hover:bg-blue-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
            >
              <Check className="w-3 h-3" />
              <span>Save Endpoint</span>
            </button>
            <button
              type="button"
              onClick={handleTestEnglishCustomEndpoint}
              disabled={isEnglishCustomTesting}
              className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-blue-500/40 bg-blue-500/10 hover:bg-blue-500/20 text-blue-500 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
            >
              <Play className="w-3 h-3 fill-current" />
              <span>{isEnglishCustomTesting ? 'Testing...' : 'Test Endpoint'}</span>
            </button>
          </div>
          <button
            type="button"
            onClick={handleClearEnglishCustomConfig}
            className={`flex items-center gap-1 px-2 py-1 rounded text-xs ${theme.textMuted} hover:text-red-500 transition-colors cursor-pointer whitespace-nowrap`}
          >
            <Trash2 className="w-3 h-3" />
            <span>Clear</span>
          </button>
        </div>
        {englishTtsNotice && (
          <div className="p-2 rounded-lg bg-blue-500/10 border border-blue-500/30 text-blue-500 text-xs">
            {englishTtsNotice}
          </div>
        )}
      </div>
    </div>
  );
};
