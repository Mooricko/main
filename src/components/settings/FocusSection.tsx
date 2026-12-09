import React from 'react';
import { MoveHorizontal } from 'lucide-react';
import { DRIFT_INTENSITY_CONFIGS } from '../../utils/driftAnimation';
import { SettingItemId } from '../../utils/settingsCatalog';
import { SettingsSectionSharedProps } from './types';

export type FocusSettingId =
  | 'rsvp-chunks'
  | 'paragraph-blur'
  | 'optical-center'
  | 'fading-zoom'
  | 'reticle-guides'
  | 'vertical-rail'
  | 'drift-animation'
  | 'heatmap-progress';

export function isFocusSettingId(id: SettingItemId): id is FocusSettingId {
  return (
    id === 'rsvp-chunks' ||
    id === 'paragraph-blur' ||
    id === 'optical-center' ||
    id === 'fading-zoom' ||
    id === 'reticle-guides' ||
    id === 'vertical-rail' ||
    id === 'drift-animation' ||
    id === 'heatmap-progress'
  );
}

interface FocusSettingItemProps extends SettingsSectionSharedProps {
  itemId: FocusSettingId;
}

export const FocusSettingItem: React.FC<FocusSettingItemProps> = ({
  itemId,
  settings,
  onUpdateSettings,
  theme,
  highlight,
  rowSurfaceClass,
}) => {
  switch (itemId) {
    case 'rsvp-chunks':
      return (
        <div className={`p-3.5 ${rowSurfaceClass} space-y-2.5`}>
          <div className="flex items-center justify-between gap-2">
            <div>
              <div className={`text-xs font-semibold ${theme.textPrimary}`}>RSVP Words Per Flash</div>
              <div className={`text-[11px] ${theme.textMuted}`}>
                Choose 1, 3, or 5 words shown at once with smooth transitions
              </div>
            </div>
            <span className={`font-mono tabular-nums text-xs font-semibold shrink-0 ${highlight.textClass}`}>
              {settings.chunkSize || 1} {settings.chunkSize === 1 ? 'word' : 'words'}
            </span>
          </div>

          <div className="grid grid-cols-3 gap-2">
            {([1, 3, 5] as const).map((count) => {
              const isSelected = (settings.chunkSize || 1) === count;
              return (
                <button
                  key={count}
                  type="button"
                  onClick={() => onUpdateSettings({ chunkSize: count })}
                  className={`py-2 px-1 rounded-lg border text-xs font-semibold transition-all flex flex-col items-center justify-center ${
                    isSelected
                      ? `${highlight.bgBadge} border shadow-xs`
                      : `${theme.borderClass} ${theme.inputBg} ${theme.textMuted} hover:${theme.textPrimary}`
                  }`}
                  style={isSelected ? { borderColor: highlight.hex, color: highlight.hex } : undefined}
                >
                  <span className="text-sm font-mono tabular-nums">{count}</span>
                  <span className="text-[10px] opacity-80 font-normal">
                    {count === 1 ? 'Single' : count === 3 ? 'Triad' : 'Clause'}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      );

    case 'paragraph-blur':
      return (
        <label
          htmlFor="toggle-paragraph-blur-settings"
          className={`flex items-center justify-between gap-3 p-3.5 ${rowSurfaceClass} cursor-pointer`}
        >
          <div>
            <div className={`text-xs font-semibold ${theme.textPrimary}`}>Paragraph Focus Blur</div>
            <div className={`text-[11px] ${theme.textMuted}`}>
              Blurs surrounding text in Flow mode and unblurs only the active or hovered paragraph
            </div>
          </div>
          <input
            id="toggle-paragraph-blur-settings"
            type="checkbox"
            checked={settings.focusParagraphBlur}
            onChange={(e) => onUpdateSettings({ focusParagraphBlur: e.target.checked })}
            className="w-4 h-4 rounded accent-red-500 cursor-pointer shrink-0"
          />
        </label>
      );

    case 'optical-center':
      return (
        <label
          htmlFor="toggle-optical-center"
          className={`flex items-center justify-between gap-3 p-3.5 ${rowSurfaceClass} cursor-pointer`}
        >
          <div>
            <div className={`text-xs font-semibold ${theme.textPrimary}`}>Optical Center Lock (ORP)</div>
            <div className={`text-[11px] ${theme.textMuted}`}>
              Locks highlighted letters to a fixed horizontal center point
            </div>
          </div>
          <input
            id="toggle-optical-center"
            type="checkbox"
            checked={settings.opticalCenterLock}
            onChange={(e) => onUpdateSettings({ opticalCenterLock: e.target.checked })}
            className="w-4 h-4 rounded accent-red-500 cursor-pointer shrink-0"
          />
        </label>
      );

    case 'fading-zoom':
      return (
        <label
          htmlFor="toggle-fading-zoom-entrance"
          className={`flex items-center justify-between gap-3 p-3.5 ${rowSurfaceClass} cursor-pointer`}
        >
          <div>
            <div className={`text-xs font-semibold ${theme.textPrimary}`}>Fading Zoom Entrance</div>
            <div className={`text-[11px] ${theme.textMuted}`}>
              Subtle scale and depth fade on incoming words to anchor gaze in the center
            </div>
          </div>
          <input
            id="toggle-fading-zoom-entrance"
            type="checkbox"
            checked={settings.fadingZoomEntrance !== false}
            onChange={(e) => onUpdateSettings({ fadingZoomEntrance: e.target.checked })}
            className="w-4 h-4 rounded accent-red-500 cursor-pointer shrink-0"
          />
        </label>
      );

    case 'reticle-guides':
      return (
        <label
          htmlFor="toggle-reticle-guides"
          className={`flex items-center justify-between gap-3 p-3.5 ${rowSurfaceClass} cursor-pointer`}
        >
          <div>
            <div className={`text-xs font-semibold ${theme.textPrimary}`}>Center Focus Reticles</div>
            <div className={`text-[11px] ${theme.textMuted}`}>
              Top and bottom guide ticks pointing to the highlighted anchor
            </div>
          </div>
          <input
            id="toggle-reticle-guides"
            type="checkbox"
            checked={settings.showReticleGuides}
            onChange={(e) => onUpdateSettings({ showReticleGuides: e.target.checked })}
            className="w-4 h-4 rounded accent-red-500 cursor-pointer shrink-0"
          />
        </label>
      );

    case 'vertical-rail':
      return (
        <label
          htmlFor="toggle-vertical-progress-rail"
          className={`flex items-center justify-between gap-3 p-3.5 ${rowSurfaceClass} cursor-pointer`}
        >
          <div>
            <div className={`text-xs font-semibold ${theme.textPrimary}`}>
              Vertical Right-Edge Progress Rail
            </div>
            <div className={`text-[11px] ${theme.textMuted}`}>
              Interactive vertical scrubber on the right screen edge for continuous spatial awareness
            </div>
          </div>
          <input
            id="toggle-vertical-progress-rail"
            type="checkbox"
            checked={settings.showVerticalProgressRail !== false}
            onChange={(e) => onUpdateSettings({ showVerticalProgressRail: e.target.checked })}
            className="w-4 h-4 rounded accent-red-500 cursor-pointer shrink-0"
          />
        </label>
      );

    case 'drift-animation':
      return (
        <div
          className={`p-3.5 rounded-xl border transition-all ${
            settings.driftAnimation
              ? 'border-cyan-500/40 bg-cyan-500/5'
              : `${theme.borderClass} ${theme.accentSurface}`
          }`}
        >
          <div className="flex items-start justify-between gap-3">
            <div className="flex items-start gap-2.5">
              <div
                className={`p-2 rounded-lg mt-0.5 shrink-0 ${
                  settings.driftAnimation
                    ? 'bg-cyan-600 text-white'
                    : `${theme.inputBg} ${theme.textMuted}`
                }`}
              >
                <MoveHorizontal className="w-4 h-4" />
              </div>
              <div>
                <div className={`text-xs font-semibold ${theme.textPrimary}`}>
                  Drift Animation
                </div>
                <div className={`text-[11px] ${theme.textMuted} mt-0.5`}>
                  Gently shifts the active word horizontally every few phrases to reduce visual fatigue and gaze lock.
                </div>
              </div>
            </div>
            <input
              id="toggle-drift-animation"
              type="checkbox"
              checked={settings.driftAnimation}
              onChange={(e) => onUpdateSettings({ driftAnimation: e.target.checked })}
              className="w-4 h-4 rounded accent-cyan-500 cursor-pointer mt-1 shrink-0"
            />
          </div>

          {settings.driftAnimation && (
            <div className={`mt-3 pt-3 border-t ${theme.borderClass} space-y-2`}>
              <div className="flex items-center justify-between text-xs">
                <span className={theme.textMuted}>Drift Amplitude</span>
                <span className="font-mono tabular-nums text-cyan-500 font-semibold">
                  {DRIFT_INTENSITY_CONFIGS[settings.driftIntensity || 'moderate'].maxOffset}
                </span>
              </div>

              <div className={`grid grid-cols-3 p-1 rounded-xl border ${theme.borderClass} ${theme.inputBg} gap-1`}>
                {(['subtle', 'moderate', 'dynamic'] as const).map((level) => {
                  const isSelected = (settings.driftIntensity || 'moderate') === level;
                  const conf = DRIFT_INTENSITY_CONFIGS[level];
                  return (
                    <button
                      key={level}
                      type="button"
                      onClick={() => onUpdateSettings({ driftIntensity: level })}
                      className={`py-1.5 px-2 rounded-lg text-xs font-semibold transition-all flex flex-col items-center justify-center gap-0.5 ${
                        isSelected ? 'text-white shadow-xs' : `${theme.textMuted} hover:${theme.textPrimary}`
                      }`}
                      style={isSelected ? { backgroundColor: highlight.hex } : undefined}
                    >
                      <span className="capitalize">{conf.label}</span>
                      <span className="text-[10px] opacity-80 font-mono tabular-nums">{conf.maxOffset}</span>
                    </button>
                  );
                })}
              </div>
              <p className={`text-[11px] ${theme.textMuted} text-center pt-0.5`}>
                {DRIFT_INTENSITY_CONFIGS[settings.driftIntensity || 'moderate'].description}
              </p>
            </div>
          )}
        </div>
      );

    case 'heatmap-progress':
      return (
        <label
          htmlFor="toggle-heatmap-progress"
          className={`flex items-center justify-between gap-3 p-3.5 ${rowSurfaceClass} cursor-pointer`}
        >
          <div>
            <div className={`text-xs font-semibold ${theme.textPrimary}`}>
              Reading Complexity Heatmap
            </div>
            <div className={`text-[11px] ${theme.textMuted}`}>
              Color-gradient progress bar mapping dwell time and complex sections
            </div>
          </div>
          <input
            id="toggle-heatmap-progress"
            type="checkbox"
            checked={settings.showHeatmapProgress !== false}
            onChange={(e) => onUpdateSettings({ showHeatmapProgress: e.target.checked })}
            className="w-4 h-4 rounded accent-red-500 cursor-pointer shrink-0"
          />
        </label>
      );
  }
};
