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
  Zap,
} from 'lucide-react';
import { UseTtsSettingsReturn } from '../../hooks/useTtsSettings';
import { farsiOfflineTts } from '../../services/tts/farsiOfflineTTS';
import { SettingsSectionSharedProps } from './types';

interface FarsiTtsPanelProps extends Pick<
  SettingsSectionSharedProps,
  'settings' | 'onUpdateSettings' | 'theme' | 'inputFieldClass'
> {
  tts: UseTtsSettingsReturn;
}

export const FarsiTtsPanel: React.FC<FarsiTtsPanelProps> = ({
  settings,
  onUpdateSettings,
  theme,
  inputFieldClass,
  tts,
}) => {
  const {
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
  } = tts;

  return (
    <div className="space-y-4">
      <button
        type="button"
        onClick={() => {
          farsiOfflineTts.setEngine('piper');
          onUpdateSettings({
            fontFamily: 'vazirmatn',
            speechVoiceURI: 'farsi-piper-neural',
            farsiTtsEngine: 'piper',
            speechNarration: true,
            highlightStyle: 'middle-two',
          });
        }}
        className="w-full flex items-center justify-center gap-1.5 px-3 py-2 rounded-lg border border-red-500/30 bg-red-500/10 hover:bg-red-500/15 text-xs font-semibold text-red-500 transition-colors cursor-pointer"
      >
        <Sparkles className="w-3.5 h-3.5" />
        <span>بهینه‌سازی سریع برای فارسی (Apply Farsi Font &amp; Voice)</span>
      </button>

      <div className={`pt-3 border-t ${theme.borderClass} space-y-3.5`}>
        <div className="flex items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <Cpu className="w-4 h-4 text-red-500 shrink-0" />
            <div>
              <div className={`text-xs font-semibold ${theme.textPrimary}`}>
                موتور گفتار آفلاین فارسی (Offline Farsi TTS)
              </div>
              <div className={`text-[11px] ${theme.textMuted}`}>
                Offline WASM &amp; ONNX Multi-Engine Pipeline
              </div>
            </div>
          </div>
        </div>

        {/* Engine Selection Buttons */}
        <div className="grid grid-cols-2 gap-2">
          <button
            type="button"
            onClick={() => handleSelectFarsiEngine('tiny-ava')}
            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              currentFarsiEngine === 'tiny-ava'
                ? 'border-red-500 bg-red-500/10 ring-1 ring-red-500/30'
                : `${theme.borderClass} ${theme.inputBg} hover:border-slate-500/40`
            }`}
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className={`text-xs font-semibold ${theme.textPrimary} flex items-center gap-1 truncate`}>
                <Sparkles className="w-3.5 h-3.5 text-rose-500 shrink-0" />
                <span className="truncate">tiny-ava</span>
              </span>
              {currentFarsiEngine === 'tiny-ava' && (
                <CheckCircle2 className="w-3.5 h-3.5 text-red-500 shrink-0" />
              )}
            </div>
            <p className={`text-[10px] ${theme.textMuted} leading-tight`}>
              پریسا / مانا / مایا (~29MB)
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSelectFarsiEngine('piper')}
            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              currentFarsiEngine === 'piper'
                ? 'border-red-500 bg-red-500/10 ring-1 ring-red-500/30'
                : `${theme.borderClass} ${theme.inputBg} hover:border-slate-500/40`
            }`}
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className={`text-xs font-semibold ${theme.textPrimary} flex items-center gap-1 truncate`}>
                <Sparkles className="w-3.5 h-3.5 text-purple-500 shrink-0" />
                <span className="truncate">Piper ONNX</span>
              </span>
              {currentFarsiEngine === 'piper' && (
                <CheckCircle2 className="w-3.5 h-3.5 text-red-500 shrink-0" />
              )}
            </div>
            <p className={`text-[10px] ${theme.textMuted} leading-tight`}>
              طبیعی (~25MB)
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSelectFarsiEngine('espeak')}
            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              currentFarsiEngine === 'espeak'
                ? 'border-red-500 bg-red-500/10 ring-1 ring-red-500/30'
                : `${theme.borderClass} ${theme.inputBg} hover:border-slate-500/40`
            }`}
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className={`text-xs font-semibold ${theme.textPrimary} flex items-center gap-1 truncate`}>
                <Zap className="w-3.5 h-3.5 text-amber-500 shrink-0" />
                <span className="truncate">eSpeak NG</span>
              </span>
              {currentFarsiEngine === 'espeak' && (
                <CheckCircle2 className="w-3.5 h-3.5 text-red-500 shrink-0" />
              )}
            </div>
            <p className={`text-[10px] ${theme.textMuted} leading-tight`}>
              سریع و سبک (&lt; 5MB)
            </p>
          </button>

          <button
            type="button"
            onClick={() => handleSelectFarsiEngine('custom')}
            className={`p-2.5 rounded-xl border text-left transition-all cursor-pointer ${
              currentFarsiEngine === 'custom'
                ? 'border-red-500 bg-red-500/10 ring-1 ring-red-500/30'
                : `${theme.borderClass} ${theme.inputBg} hover:border-slate-500/40`
            }`}
          >
            <div className="flex items-center justify-between gap-1 mb-1">
              <span className={`text-xs font-semibold ${theme.textPrimary} flex items-center gap-1 truncate`}>
                <Headphones className="w-3.5 h-3.5 text-emerald-500 shrink-0" />
                <span className="truncate">Custom</span>
              </span>
              {currentFarsiEngine === 'custom' && (
                <CheckCircle2 className="w-3.5 h-3.5 text-red-500 shrink-0" />
              )}
            </div>
            <p className={`text-[10px] ${theme.textMuted} leading-tight`}>
              سرور اختصاصی
            </p>
          </button>
        </div>

        {/* Farsi Custom Endpoint Configuration */}
        {currentFarsiEngine === 'custom' && (
          <div className={`pt-3 border-t ${theme.borderClass} space-y-2.5`}>
            <div className="flex items-center justify-between text-xs">
              <span className={`font-semibold ${theme.textPrimary} flex items-center gap-1.5`}>
                <Headphones className="w-3.5 h-3.5 text-emerald-500" />
                موتور گفتار سفارشی فارسی
              </span>
              <span className={`text-[11px] font-mono ${theme.textMuted}`}>OpenAI Compatible</span>
            </div>
            <p className={`text-[11px] ${theme.textMuted} leading-relaxed`}>
              تنظیم سرور OpenAI-compatible برای مدل‌های گفتاری فارسی (مانند Kokoro Persian، Vahid، یا سرور محلی).
            </p>
            <div className="space-y-2">
              <div>
                <label className={`block text-[11px] ${theme.textMuted} mb-1`}>
                  آدرس سرور (Base URL / Endpoint)
                </label>
                <input
                  type="text"
                  value={farsiCustomConfig.baseUrl}
                  onChange={(e) =>
                    setFarsiCustomConfig((c) => ({ ...c, baseUrl: e.target.value }))
                  }
                  placeholder="https://api.openai.com/v1"
                  className={inputFieldClass}
                />
              </div>
              <div>
                <label className={`block text-[11px] ${theme.textMuted} mb-1`}>
                  کلید API (اختیاری برای سرور محلی)
                </label>
                <input
                  type="password"
                  value={farsiCustomKeyInput}
                  onChange={(e) => setFarsiCustomKeyInput(e.target.value)}
                  placeholder="API key (Bearer token)"
                  autoComplete="off"
                  className={inputFieldClass}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className={`block text-[11px] ${theme.textMuted} mb-1`}>
                    نام مدل (Model)
                  </label>
                  <input
                    type="text"
                    value={farsiCustomConfig.model}
                    onChange={(e) =>
                      setFarsiCustomConfig((c) => ({ ...c, model: e.target.value }))
                    }
                    placeholder="fa-tts یا tts-1"
                    className={inputFieldClass}
                  />
                </div>
                <div>
                  <label className={`block text-[11px] ${theme.textMuted} mb-1`}>
                    نام گوینده (Voice)
                  </label>
                  <input
                    type="text"
                    value={farsiCustomConfig.voice}
                    onChange={(e) =>
                      setFarsiCustomConfig((c) => ({ ...c, voice: e.target.value }))
                    }
                    placeholder="vahid یا alloy"
                    className={inputFieldClass}
                  />
                </div>
              </div>
            </div>
            <div className="flex items-center justify-between pt-1 gap-2 flex-wrap">
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleSaveFarsiCustomConfig}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap"
                >
                  <Check className="w-3 h-3" />
                  <span>ذخیره تنظیمات فارسی</span>
                </button>
                <button
                  type="button"
                  onClick={handleTestFarsiCustomEndpoint}
                  disabled={isFarsiCustomTesting}
                  className="flex items-center gap-1 px-3 py-1.5 rounded-lg border border-emerald-500/40 bg-emerald-500/10 hover:bg-emerald-500/20 text-emerald-500 text-xs font-semibold transition-colors cursor-pointer whitespace-nowrap disabled:opacity-50"
                >
                  <Play className="w-3 h-3 fill-current" />
                  <span>{isFarsiCustomTesting ? 'در حال تست...' : 'تست اتصال فارسی'}</span>
                </button>
              </div>
              <button
                type="button"
                onClick={handleClearFarsiCustomConfig}
                className={`flex items-center gap-1 px-2 py-1 rounded text-xs ${theme.textMuted} hover:text-red-500 transition-colors cursor-pointer whitespace-nowrap`}
              >
                <Trash2 className="w-3 h-3" />
                <span>پاک‌کردن</span>
              </button>
            </div>
          </div>
        )}

        {/* tiny-ava Voice Selection & Offline Cache */}
        {currentFarsiEngine === 'tiny-ava' && (
          <div className={`pt-3 border-t ${theme.borderClass} space-y-3`}>
            <div className="space-y-1.5">
              <div className="flex items-center justify-between text-xs">
                <span className={`font-semibold ${theme.textPrimary}`}>
                  گوینده tiny-ava (Voice)
                </span>
                <span className={`text-[10px] font-mono ${theme.textMuted}`}>24 kHz ONNX</span>
              </div>
              <div className="grid grid-cols-3 gap-1.5">
                {([
                  { id: 'parisa' as const, label: 'Parisa', sub: 'پریسا (~29MB)' },
                  { id: 'mana' as const, label: 'Mana', sub: 'مانا (دانلود در انتخاب)' },
                  { id: 'maya' as const, label: 'Maya', sub: 'مایا EN (دانلود در انتخاب)' },
                ]).map((v) => {
                  const isCached = cachedTinyAvaVoices.includes(v.id);
                  return (
                    <button
                      key={v.id}
                      type="button"
                      onClick={() => handleSelectTinyAvaVoice(v.id)}
                      className={`px-2 py-2 rounded-lg border text-center transition-all cursor-pointer ${
                        currentTinyAvaVoice === v.id
                          ? 'border-red-500 bg-red-500/10 text-red-400'
                          : `${theme.borderClass} ${theme.inputBg} ${theme.textMuted} hover:border-slate-500/40`
                      }`}
                    >
                      <div className={`text-xs font-semibold flex items-center justify-center gap-1 ${currentTinyAvaVoice === v.id ? 'text-red-400' : theme.textPrimary}`}>
                        <span>{v.label}</span>
                        {isCached && <Check className="w-3 h-3 text-emerald-500 shrink-0" />}
                      </div>
                      <div className={`text-[10px] ${theme.textMuted} truncate`}>
                        {isCached ? 'آماده آفلاین' : v.sub}
                      </div>
                    </button>
                  );
                })}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
              <span className={`font-semibold ${theme.textPrimary} flex items-center gap-1.5`}>
                <Layers className="w-3.5 h-3.5 text-rose-400" />
                وضعیت کش مدل tiny-ava
              </span>

              {tinyAvaCache.status === 'downloading' ? (
                <span className="flex items-center gap-1 text-[11px] font-mono tabular-nums font-medium text-amber-500">
                  <Activity className="w-3 h-3 animate-spin" />
                  {tinyAvaCache.loadedBytes && tinyAvaCache.totalBytes
                    ? `${(tinyAvaCache.loadedBytes / (1024 * 1024)).toFixed(1)} / ${(tinyAvaCache.totalBytes / (1024 * 1024)).toFixed(1)} MB (${tinyAvaCache.downloadProgress}%)`
                    : `${tinyAvaCache.downloadProgress}%`}
                </span>
              ) : isSelectedTinyAvaVoiceCached ? (
                <span className="text-[11px] font-medium text-emerald-500">
                  ذخیره آفلاین ({(tinyAvaCache.sizeBytes / (1024 * 1024)).toFixed(1)} MB)
                </span>
              ) : (
                <span className={`text-[11px] ${theme.textMuted}`}>
                  {currentTinyAvaVoice === 'parisa'
                    ? 'دانلود یک‌باره (~29 MB برای G2P + Parisa)'
                    : `دانلود در صورت انتخاب (${currentTinyAvaVoice} · ~38 MB)`}
                </span>
              )}
            </div>

            {tinyAvaCache.status === 'downloading' && (
              <div className="space-y-1">
                <div className={`w-full ${theme.sliderTrack} h-1.5 rounded-full overflow-hidden`}>
                  <div
                    className="bg-red-500 h-full transition-all duration-300"
                    style={{ width: `${tinyAvaCache.downloadProgress}%` }}
                  />
                </div>
                {tinyAvaCache.statusDetail && (
                  <div className={`text-[10px] font-mono ${theme.textMuted}`}>{tinyAvaCache.statusDetail}</div>
                )}
              </div>
            )}

            <div className="flex items-center justify-between gap-2 flex-wrap">
              <div className="flex items-center gap-2 flex-wrap">
                {!isSelectedTinyAvaVoiceCached && (
                  <button
                    type="button"
                    onClick={() => handleDownloadTinyAva(currentTinyAvaVoice)}
                    disabled={tinyAvaCache.status === 'downloading'}
                    className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>
                      {tinyAvaCache.status === 'downloading'
                        ? `Downloading (${tinyAvaCache.downloadProgress}%)...`
                        : currentTinyAvaVoice === 'parisa'
                          ? 'دانلود G2P + Parisa (~29 MB)'
                          : `دانلود صدای ${currentTinyAvaVoice} (~38 MB)`}
                    </span>
                  </button>
                )}

                {tinyAvaCache.isOfflineReady && (
                  <button
                    id="clear-tiny-ava-cache-btn"
                    type="button"
                    onClick={handleClearTinyAvaCache}
                    className={`flex items-center gap-1 px-2.5 py-1.5 rounded-lg border ${theme.borderClass} text-xs ${theme.textMuted} hover:text-red-500 transition-colors cursor-pointer`}
                    title="حذف مدل‌های کش‌شده tiny-ava از حافظه مرورگر"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>Clear cached models</span>
                  </button>
                )}
              </div>

              <button
                type="button"
                onClick={handleTestFarsiOfflineTts}
                disabled={isFarsiPreviewPlaying}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-500 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>{isFarsiPreviewPlaying ? 'در حال پخش...' : 'تست صدای tiny-ava'}</span>
              </button>
            </div>

            <p className={`text-[10px] ${theme.textMuted} leading-relaxed`}>
              Powered by{' '}
              <a
                href="https://huggingface.co/mehdi-hf/tiny-ava"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-red-400 transition-colors"
              >
                tiny-ava (Mehdi Allahyari / OncillaAI)
              </a>{' '}
              · CC BY 4.0
            </p>
          </div>
        )}

        {/* Piper Model Cache & Download Status */}
        {currentFarsiEngine !== 'tiny-ava' && (
          <div className={`pt-3 border-t ${theme.borderClass} space-y-2.5`}>
            <div className="flex items-center justify-between gap-2 text-xs flex-wrap">
              <span className={`font-semibold ${theme.textPrimary} flex items-center gap-1.5`}>
                <Layers className="w-3.5 h-3.5 text-slate-400" />
                وضعیت مدل هوش مصنوعی (Piper Model)
              </span>

              {piperCache.isOfflineReady ? (
                <span className="text-[11px] font-medium text-emerald-500">
                  ذخیره در IndexedDB (آماده آفلاین)
                </span>
              ) : piperCache.status === 'downloading' ? (
                <span className="flex items-center gap-1 text-[11px] font-mono tabular-nums font-medium text-amber-500">
                  <Activity className="w-3 h-3 animate-spin" />
                  دانلود: {piperCache.downloadProgress}%
                </span>
              ) : (
                <span className={`text-[11px] ${theme.textMuted}`}>
                  دانلود نشده (فال‌بک فعال)
                </span>
              )}
            </div>

            {piperCache.status === 'downloading' && (
              <div className={`w-full ${theme.sliderTrack} h-1.5 rounded-full overflow-hidden`}>
                <div
                  className="bg-red-500 h-full transition-all duration-300"
                  style={{ width: `${piperCache.downloadProgress}%` }}
                />
              </div>
            )}

            <div className="flex items-center justify-between gap-2 flex-wrap">
              {!piperCache.isOfflineReady ? (
                <button
                  type="button"
                  onClick={handleDownloadPiper}
                  disabled={piperCache.status === 'downloading'}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-red-600 hover:bg-red-500 text-white text-xs font-semibold transition-colors disabled:opacity-50 cursor-pointer"
                >
                  <Download className="w-3.5 h-3.5" />
                  <span>
                    {piperCache.status === 'downloading'
                      ? 'در حال دانلود...'
                      : 'دانلود و ذخیره آفلاین مدل (~25MB)'}
                  </span>
                </button>
              ) : (
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={handleClearPiperCache}
                    className={`flex items-center gap-1 px-2.5 py-1 rounded-lg border ${theme.borderClass} text-xs ${theme.textMuted} hover:text-red-500 transition-colors cursor-pointer`}
                    title="حذف مدل از حافظه محلی برای آزادسازی فضا"
                  >
                    <Trash2 className="w-3 h-3" />
                    <span>پاک‌کردن کش</span>
                  </button>
                  <span className={`text-[11px] font-mono tabular-nums ${theme.textMuted}`}>
                    {(piperCache.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                  </span>
                </div>
              )}

              <button
                type="button"
                onClick={handleTestFarsiOfflineTts}
                disabled={isFarsiPreviewPlaying}
                className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg border border-red-500/40 bg-red-500/10 hover:bg-red-500/20 text-red-500 text-xs font-semibold transition-all cursor-pointer disabled:opacity-50 whitespace-nowrap"
              >
                <Play className="w-3 h-3 fill-current" />
                <span>{isFarsiPreviewPlaying ? 'در حال پخش...' : 'تست گفتار فارسی'}</span>
              </button>
            </div>
          </div>
        )}

        {farsiTtsNotice && (
          <div
            role="status"
            aria-live="polite"
            className="p-2.5 rounded-lg bg-amber-500/10 border border-amber-500/30 text-amber-500 text-xs leading-relaxed flex items-start justify-between gap-2"
          >
            <div className="flex items-start gap-1.5">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{farsiTtsNotice}</span>
            </div>
            <button
              type="button"
              onClick={dismissFarsiTtsNotice}
              aria-label="Dismiss status notice"
              className="text-amber-500/70 hover:text-amber-400 shrink-0 cursor-pointer"
            >
              <X className="w-3.5 h-3.5" />
            </button>
          </div>
        )}

        {/* Farsi Speech Speed & Pitch Sliders */}
        <div className={`grid grid-cols-2 gap-3 pt-3 border-t ${theme.borderClass}`}>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className={`font-medium ${theme.textMuted}`}>سرعت گفتار فارسی</span>
              <span className={`font-mono tabular-nums font-semibold ${theme.textPrimary}`}>
                {(settings.farsiTtsSpeed || 1.0).toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min="0.6"
              max="1.8"
              step="0.1"
              value={settings.farsiTtsSpeed || 1.0}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                onUpdateSettings({ farsiTtsSpeed: val });
              }}
              className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer ${theme.sliderTrack} accent-red-500`}
            />
          </div>

          <div className="space-y-1.5">
            <div className="flex items-center justify-between text-xs">
              <span className={`font-medium ${theme.textMuted}`}>زیروبمی (Pitch)</span>
              <span className={`font-mono tabular-nums font-semibold ${theme.textPrimary}`}>
                {(settings.farsiTtsPitch || 1.0).toFixed(1)}x
              </span>
            </div>
            <input
              type="range"
              min="0.7"
              max="1.3"
              step="0.1"
              value={settings.farsiTtsPitch || 1.0}
              onChange={(e) => {
                const val = parseFloat(e.target.value);
                onUpdateSettings({ farsiTtsPitch: val });
              }}
              className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer ${theme.sliderTrack} accent-red-500`}
            />
          </div>
        </div>
      </div>
    </div>
  );
};
