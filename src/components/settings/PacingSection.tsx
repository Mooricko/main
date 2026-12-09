import React from 'react';
import { Bell, BellOff, Flame, Timer, Zap } from 'lucide-react';
import { WarmupStatus } from '../../types';
import { SettingItemId } from '../../utils/settingsCatalog';
import { SettingsSectionSharedProps } from './types';

export type PacingSettingId =
  | 'smart-auto-pause'
  | 'smart-pace'
  | 'warmup-mode'
  | 'punctuation-pauses'
  | 'do-not-disturb'
  | 'focus-timer';

export function isPacingSettingId(id: SettingItemId): id is PacingSettingId {
  return (
    id === 'smart-auto-pause' ||
    id === 'smart-pace' ||
    id === 'warmup-mode' ||
    id === 'punctuation-pauses' ||
    id === 'do-not-disturb' ||
    id === 'focus-timer'
  );
}

interface PacingSettingItemProps extends SettingsSectionSharedProps {
  itemId: PacingSettingId;
  warmupStatus?: WarmupStatus;
  onResetWarmup?: () => void;
  onOpenTimerModal?: () => void;
  onClose: () => void;
}

export const PacingSettingItem: React.FC<PacingSettingItemProps> = ({
  itemId,
  settings,
  onUpdateSettings,
  theme,
  rowSurfaceClass,
  warmupStatus,
  onResetWarmup,
  onOpenTimerModal,
  onClose,
}) => {
  switch (itemId) {
    case 'smart-auto-pause':
      return (
        <label
          htmlFor="toggle-smart-auto-pause"
          className={`flex items-center justify-between gap-3 p-3.5 ${rowSurfaceClass} cursor-pointer`}
        >
          <div>
            <div className={`text-xs font-semibold ${theme.textPrimary}`}>Smart Auto-Pause</div>
            <div className={`text-[11px] ${theme.textMuted}`}>
              Pauses RSVP automatically when the pointer leaves the window or the tab loses focus
            </div>
          </div>
          <input
            id="toggle-smart-auto-pause"
            type="checkbox"
            checked={settings.smartAutoPause !== false}
            onChange={(e) => onUpdateSettings({ smartAutoPause: e.target.checked })}
            className="w-4 h-4 rounded accent-red-500 cursor-pointer shrink-0"
          />
        </label>
      );

    case 'smart-pace':
      return (
        <div
          className={`p-3.5 rounded-xl border transition-all ${
            settings.smartPace
              ? 'border-indigo-500/40 bg-indigo-500/5'
              : `${theme.borderClass} ${theme.accentSurface}`
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div
                className={`p-2 rounded-lg mt-0.5 shrink-0 ${
                  settings.smartPace
                    ? 'bg-indigo-600 text-white'
                    : `${theme.inputBg} ${theme.textMuted}`
                }`}
              >
                <Zap className="w-4 h-4" />
              </div>
              <div>
                <div className={`text-xs font-semibold ${theme.textPrimary}`}>
                  Smart Pace · Adaptive Speed
                </div>
                <div className={`text-[11px] mt-0.5 ${theme.textMuted} leading-relaxed`}>
                  Detects word length and syllable complexity, slowing down for dense words and speeding up for short ones.
                </div>
              </div>
            </div>
            <input
              id="toggle-smart-pace-setting"
              type="checkbox"
              checked={settings.smartPace}
              onChange={(e) => onUpdateSettings({ smartPace: e.target.checked })}
              className="w-4 h-4 rounded accent-indigo-500 cursor-pointer mt-1 shrink-0"
            />
          </div>

          {settings.smartPace && (
            <div className={`mt-3 pt-2.5 border-t ${theme.borderClass} flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] ${theme.textMuted}`}>
              <span>
                <strong className={theme.textPrimary}>Short words:</strong>{' '}
                <span className="font-mono tabular-nums">15%–35% faster</span>
              </span>
              <span aria-hidden="true">·</span>
              <span>
                <strong className={theme.textPrimary}>Complex words:</strong>{' '}
                <span className="font-mono tabular-nums">20%–45% slower</span>
              </span>
            </div>
          )}
        </div>
      );

    case 'warmup-mode':
      return (
        <div
          className={`p-3.5 rounded-xl border transition-all ${
            settings.warmupMode
              ? 'border-amber-500/40 bg-amber-500/5'
              : `${theme.borderClass} ${theme.accentSurface}`
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div
                className={`p-2 rounded-lg mt-0.5 shrink-0 ${
                  settings.warmupMode
                    ? 'bg-amber-600 text-white'
                    : `${theme.inputBg} ${theme.textMuted}`
                }`}
              >
                <Flame className="w-4 h-4" />
              </div>
              <div>
                <div className={`text-xs font-semibold ${theme.textPrimary}`}>
                  Warm-up Mode · First 300 Words
                </div>
                <div className={`text-[11px] mt-0.5 ${theme.textMuted} leading-relaxed`}>
                  Gradually ramps speed from your starting pace to target{' '}
                  <span className="font-mono tabular-nums">{settings.wpm}</span> WPM over the first 300 words.
                </div>
              </div>
            </div>
            <input
              id="toggle-warmup-mode-setting"
              type="checkbox"
              checked={settings.warmupMode}
              onChange={(e) => onUpdateSettings({ warmupMode: e.target.checked })}
              className="w-4 h-4 rounded accent-amber-500 cursor-pointer mt-1 shrink-0"
            />
          </div>

          {settings.warmupMode && (
            <div className={`mt-3 pt-3 border-t ${theme.borderClass} space-y-3`}>
              <div className="flex items-center justify-between text-xs">
                <label htmlFor="slider-warmup-start-wpm" className={theme.textMuted}>
                  Warm-up Starting Speed
                </label>
                <span className="font-mono tabular-nums font-semibold text-amber-500">
                  {settings.warmupStartWpm || 180} WPM
                </span>
              </div>

              <input
                id="slider-warmup-start-wpm"
                type="range"
                min={80}
                max={Math.max(100, Math.min(settings.wpm, 500))}
                step={10}
                value={Math.min(settings.warmupStartWpm || 180, settings.wpm)}
                onChange={(e) => onUpdateSettings({ warmupStartWpm: parseInt(e.target.value, 10) })}
                className={`w-full h-1.5 ${theme.sliderTrack} rounded-lg appearance-none cursor-pointer accent-amber-500`}
              />

              <div className={`flex items-center justify-between text-[11px] ${theme.textMuted}`}>
                <span className="font-mono tabular-nums">Starts at {settings.warmupStartWpm || 180} WPM</span>
                <span className="font-mono tabular-nums">Target {settings.wpm} WPM at word 300</span>
              </div>

              {warmupStatus && (
                <div className={`flex items-center justify-between p-2.5 rounded-lg border ${theme.borderClass} ${theme.inputBg} text-[11px] gap-2 flex-wrap`}>
                  <div className={`flex items-center gap-2 flex-wrap ${theme.textMuted}`}>
                    <span>Session progress:</span>
                    <span className={`font-mono tabular-nums font-semibold ${theme.textPrimary}`}>
                      {warmupStatus.sessionWordsRead} / {warmupStatus.totalWarmupWords} words
                    </span>
                    <span aria-hidden="true">·</span>
                    <span className="font-mono tabular-nums font-semibold text-amber-500">
                      {warmupStatus.isWarmingUp
                        ? `Current: ${warmupStatus.currentWpm} WPM`
                        : 'Full speed active'}
                    </span>
                  </div>
                  {onResetWarmup && (
                    <button
                      type="button"
                      onClick={onResetWarmup}
                      className={`px-2.5 py-1 rounded-lg border ${theme.borderClass} ${theme.textPrimary} hover:border-amber-500/40 text-[11px] font-medium transition-colors whitespace-nowrap`}
                    >
                      Restart Ramp
                    </button>
                  )}
                </div>
              )}
            </div>
          )}
        </div>
      );

    case 'punctuation-pauses':
      return (
        <label
          htmlFor="toggle-smart-pauses"
          className={`flex items-center justify-between gap-3 p-3.5 ${rowSurfaceClass} cursor-pointer`}
        >
          <div>
            <div className={`text-xs font-semibold ${theme.textPrimary}`}>
              Natural Punctuation Pauses
            </div>
            <div className={`text-[11px] ${theme.textMuted}`}>
              Briefly pauses at periods, commas, and paragraph breaks
            </div>
          </div>
          <input
            id="toggle-smart-pauses"
            type="checkbox"
            checked={settings.smartPunctuationPause}
            onChange={(e) => onUpdateSettings({ smartPunctuationPause: e.target.checked })}
            className="w-4 h-4 rounded accent-red-500 cursor-pointer shrink-0"
          />
        </label>
      );

    case 'do-not-disturb':
      return (
        <label
          htmlFor="toggle-dnd-settings"
          className={`flex items-center justify-between gap-3 p-3.5 ${rowSurfaceClass} cursor-pointer`}
        >
          <div className="flex items-center gap-2.5 pr-2">
            <div
              className={`p-2 rounded-lg shrink-0 ${
                settings.doNotDisturb
                  ? 'bg-red-500/15 text-red-500'
                  : `${theme.inputBg} ${theme.textMuted}`
              }`}
            >
              {settings.doNotDisturb ? <BellOff className="w-4 h-4" /> : <Bell className="w-4 h-4" />}
            </div>
            <div>
              <div className={`text-xs font-semibold ${theme.textPrimary}`}>
                Do Not Disturb During Timer{settings.doNotDisturb ? ' · Active' : ''}
              </div>
              <div className={`text-[11px] ${theme.textMuted}`}>
                Silences toast popups, alerts, and sound effects while the focus timer is running
              </div>
            </div>
          </div>
          <input
            id="toggle-dnd-settings"
            type="checkbox"
            checked={settings.doNotDisturb}
            onChange={(e) => onUpdateSettings({ doNotDisturb: e.target.checked })}
            className="w-4 h-4 rounded accent-red-500 cursor-pointer shrink-0"
          />
        </label>
      );

    case 'focus-timer':
      if (!onOpenTimerModal) return null;
      return (
        <button
          id="drawer-open-timer-btn"
          type="button"
          onClick={() => {
            onClose();
            onOpenTimerModal();
          }}
          className={`w-full flex items-center justify-center gap-2 px-4 py-2.5 rounded-xl border ${theme.borderClass} ${theme.accentSurface} ${theme.textPrimary} hover:border-red-500/40 text-xs font-semibold transition-all`}
        >
          <Timer className="w-4 h-4 text-red-500" />
          <span>Open Reading Focus Timer &amp; Sessions</span>
        </button>
      );
  }
};
