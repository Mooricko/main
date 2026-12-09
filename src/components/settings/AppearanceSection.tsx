import React from 'react';
import { Check, Moon, Sun } from 'lucide-react';
import {
  FontFamily,
  HighlightColor,
  HighlightStyle,
  LetterSpacingPreset,
  ThemeId,
} from '../../types';
import {
  FONT_CONFIGS,
  HIGHLIGHT_COLORS,
  LETTER_SPACING_PRESETS,
  THEME_CONFIGS,
  resolveLetterSpacingPreset,
} from '../../utils/themeStyles';
import { SettingItemId } from '../../utils/settingsCatalog';
import { SettingsSectionSharedProps } from './types';

export type AppearanceSettingId =
  | 'theme'
  | 'highlight-color'
  | 'highlight-pattern'
  | 'font-family'
  | 'rsvp-font-size'
  | 'flow-font-size'
  | 'letter-spacing';

export function isAppearanceSettingId(id: SettingItemId): id is AppearanceSettingId {
  return (
    id === 'theme' ||
    id === 'highlight-color' ||
    id === 'highlight-pattern' ||
    id === 'font-family' ||
    id === 'rsvp-font-size' ||
    id === 'flow-font-size' ||
    id === 'letter-spacing'
  );
}

interface AppearanceSettingItemProps extends SettingsSectionSharedProps {
  itemId: AppearanceSettingId;
}

export const AppearanceSettingItem: React.FC<AppearanceSettingItemProps> = ({
  itemId,
  settings,
  onUpdateSettings,
  theme,
  highlight,
}) => {
  switch (itemId) {
    case 'theme':
      return (
        <div className="space-y-2.5">
          <div className="flex items-center justify-between">
            <label className={`block text-xs font-semibold ${theme.textPrimary}`}>
              Color Mode &amp; Theme
            </label>
            <span className={`text-xs font-mono tabular-nums ${theme.textMuted}`}>
              {settings.theme === 'light' ? 'Light Mode' : 'Dark Mode'}
            </span>
          </div>

          <div className={`grid grid-cols-2 p-1 rounded-xl border ${theme.borderClass} ${theme.accentSurface} gap-1`}>
            <button
              type="button"
              id="settings-dark-mode-btn"
              onClick={() => {
                if (settings.theme === 'light') {
                  onUpdateSettings({ theme: 'midnight' });
                }
              }}
              className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                settings.theme !== 'light'
                  ? 'bg-slate-900 text-white shadow-xs border border-white/10'
                  : `${theme.textMuted} hover:${theme.textPrimary}`
              }`}
            >
              <Moon className="w-3.5 h-3.5 text-amber-400" />
              <span>Dark Mode</span>
            </button>

            <button
              type="button"
              id="settings-light-mode-btn"
              onClick={() => onUpdateSettings({ theme: 'light' })}
              className={`flex items-center justify-center gap-2 py-2 rounded-lg text-xs font-semibold whitespace-nowrap transition-all ${
                settings.theme === 'light'
                  ? 'bg-white text-slate-900 shadow-xs border border-slate-200'
                  : `${theme.textMuted} hover:${theme.textPrimary}`
              }`}
            >
              <Sun className="w-3.5 h-3.5 text-amber-500" />
              <span>Light Mode</span>
            </button>
          </div>

          <div className="grid grid-cols-2 gap-2 pt-0.5">
            {(Object.keys(THEME_CONFIGS) as ThemeId[]).map((themeKey) => {
              const thm = THEME_CONFIGS[themeKey];
              const isSelected = settings.theme === themeKey;
              return (
                <button
                  key={themeKey}
                  type="button"
                  onClick={() => onUpdateSettings({ theme: themeKey })}
                  className={`flex items-center justify-between p-2.5 rounded-xl border text-xs font-semibold transition-all ${
                    isSelected
                      ? `border-red-500 ring-1 ring-red-500/30 ${theme.cardBgClass}`
                      : `${theme.borderClass} ${theme.accentSurface} ${theme.textMuted} hover:${theme.textPrimary}`
                  }`}
                >
                  <div className="flex items-center gap-2 min-w-0">
                    <div
                      className="w-3.5 h-3.5 rounded-full shrink-0 border border-slate-400/40"
                      style={{ backgroundColor: thm.hexBg }}
                    />
                    <span className={`${theme.textPrimary} truncate`}>{thm.name}</span>
                  </div>
                  {isSelected && <Check className="w-3.5 h-3.5 text-red-500 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      );

    case 'highlight-color':
      return (
        <div className="space-y-2.5">
          <label className={`block text-xs font-semibold ${theme.textPrimary}`}>
            Highlight Color
          </label>
          <div className="grid grid-cols-3 gap-2">
            {(Object.keys(HIGHLIGHT_COLORS) as HighlightColor[]).map((colKey) => {
              const col = HIGHLIGHT_COLORS[colKey];
              const isSelected = settings.highlightColor === colKey;
              return (
                <button
                  key={colKey}
                  type="button"
                  onClick={() => onUpdateSettings({ highlightColor: colKey })}
                  className={`flex items-center gap-2 p-2 rounded-xl border text-xs font-semibold transition-all ${
                    isSelected
                      ? `${col.bgBadge} border font-bold shadow-xs`
                      : `${theme.borderClass} ${theme.accentSurface} ${theme.textMuted} hover:${theme.textPrimary}`
                  }`}
                >
                  <div
                    className="w-3.5 h-3.5 rounded-full shrink-0 shadow-xs"
                    style={{ backgroundColor: col.hex }}
                  />
                  <span className="truncate">{col.name.split(' ')[0]}</span>
                </button>
              );
            })}
          </div>
        </div>
      );

    case 'highlight-pattern':
      return (
        <div className="space-y-2.5">
          <label className={`block text-xs font-semibold ${theme.textPrimary}`}>
            Highlight Pattern
          </label>
          <div className="grid grid-cols-1 gap-2">
            {[
              {
                id: 'middle-two' as HighlightStyle,
                label: 'Two Middle Letters',
                example: 're[ad]er',
                desc: 'Locks vision onto the center 2 characters of each word',
              },
              {
                id: 'middle-single' as HighlightStyle,
                label: 'Single Middle Letter',
                example: 'fo[c]us',
                desc: 'Pinpoint focus at the exact mathematical center',
              },
              {
                id: 'bionic-prefix' as HighlightStyle,
                label: 'Bionic Prefix Guide',
                example: '[rea]der',
                desc: 'Highlights the first 40% to initiate rapid word recognition',
              },
            ].map((styleOpt) => {
              const isSelected = settings.highlightStyle === styleOpt.id;
              return (
                <button
                  key={styleOpt.id}
                  type="button"
                  onClick={() => onUpdateSettings({ highlightStyle: styleOpt.id })}
                  className={`p-3 rounded-xl border text-left transition-all ${
                    isSelected
                      ? `${highlight.bgBadge} border shadow-xs`
                      : `${theme.borderClass} ${theme.accentSurface} hover:border-slate-500/40`
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 mb-1">
                    <span className={`text-xs font-semibold ${isSelected ? highlight.textClass : theme.textPrimary}`}>
                      {styleOpt.label}
                    </span>
                    <span className={`font-mono text-xs font-semibold ${highlight.textClass}`}>
                      {styleOpt.example}
                    </span>
                  </div>
                  <p className={`text-xs ${theme.textMuted}`}>{styleOpt.desc}</p>
                </button>
              );
            })}
          </div>
        </div>
      );

    case 'font-family':
      return (
        <div className="space-y-2.5">
          <label className={`block text-xs font-semibold ${theme.textPrimary}`}>
            Reading Font Family
          </label>
          <div className="space-y-1.5">
            {(Object.keys(FONT_CONFIGS) as FontFamily[]).map((fontKey) => {
              const f = FONT_CONFIGS[fontKey];
              const isSelected = settings.fontFamily === fontKey;
              return (
                <button
                  key={fontKey}
                  type="button"
                  onClick={() => onUpdateSettings({ fontFamily: fontKey })}
                  className={`w-full p-2.5 rounded-xl border text-left transition-all flex items-center justify-between gap-2 ${
                    isSelected
                      ? `${highlight.bgBadge} border font-semibold shadow-xs`
                      : `${theme.borderClass} ${theme.accentSurface} hover:border-slate-500/40`
                  }`}
                >
                  <div className="min-w-0">
                    <div className={`text-xs font-semibold ${f.className} ${theme.textPrimary}`}>
                      {f.name}
                    </div>
                    <div className={`text-[11px] ${theme.textMuted}`}>{f.description}</div>
                  </div>
                  {isSelected && <Check className="w-4 h-4 text-red-500 shrink-0" />}
                </button>
              );
            })}
          </div>
        </div>
      );

    case 'rsvp-font-size':
      return (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="rsvp-font-size-slider" className={`font-semibold ${theme.textPrimary}`}>
              RSVP Word Size
            </label>
            <span className={`font-mono tabular-nums font-semibold ${theme.textPrimary}`}>
              {settings.fontSize}px
            </span>
          </div>
          <input
            id="rsvp-font-size-slider"
            type="range"
            min="32"
            max="96"
            step="2"
            value={settings.fontSize}
            onChange={(e) => onUpdateSettings({ fontSize: parseInt(e.target.value, 10) })}
            className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer ${theme.sliderTrack} accent-red-500`}
          />
        </div>
      );

    case 'flow-font-size':
      return (
        <div className="space-y-1.5">
          <div className="flex items-center justify-between text-xs">
            <label htmlFor="flow-font-size-slider" className={`font-semibold ${theme.textPrimary}`}>
              Full Text Flow Word Size
            </label>
            <span className={`font-mono tabular-nums font-semibold ${theme.textPrimary}`}>
              {settings.flowFontSize || 22}px
            </span>
          </div>
          <input
            id="flow-font-size-slider"
            type="range"
            min="14"
            max="48"
            step="2"
            value={settings.flowFontSize || 22}
            onChange={(e) => onUpdateSettings({ flowFontSize: parseInt(e.target.value, 10) })}
            className={`w-full h-1.5 rounded-lg appearance-none cursor-pointer ${theme.sliderTrack} accent-red-500`}
          />
        </div>
      );

    case 'letter-spacing': {
      const activeLetterSpacingPreset = resolveLetterSpacingPreset(settings);
      return (
        <div className="space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className={`font-semibold ${theme.textPrimary}`}>Letter Spacing Preset</span>
            <span className={`font-mono tabular-nums font-semibold capitalize ${theme.textPrimary}`}>
              {activeLetterSpacingPreset} ({LETTER_SPACING_PRESETS[activeLetterSpacingPreset].valueEm}em)
            </span>
          </div>
          <div
            id="letter-spacing-preset-toggle"
            role="group"
            aria-label="Letter spacing presets"
            className={`grid grid-cols-3 p-1 rounded-xl border ${theme.borderClass} ${theme.accentSurface} gap-1`}
          >
            {(['compact', 'comfortable', 'generous'] as LetterSpacingPreset[]).map((presetKey) => {
              const preset = LETTER_SPACING_PRESETS[presetKey];
              const isSelected = activeLetterSpacingPreset === presetKey;
              return (
                <button
                  key={presetKey}
                  id={`letter-spacing-${presetKey}-btn`}
                  type="button"
                  aria-pressed={isSelected}
                  onClick={() =>
                    onUpdateSettings({
                      letterSpacingPreset: presetKey,
                      letterSpacing: preset.valueEm,
                    })
                  }
                  className={`py-2 px-2 rounded-lg text-xs font-semibold transition-all flex flex-col items-center justify-center gap-0.5 ${
                    isSelected ? 'text-white shadow-xs' : `${theme.textMuted} hover:${theme.textPrimary}`
                  }`}
                  style={isSelected ? { backgroundColor: highlight.hex } : undefined}
                  title={preset.description}
                >
                  <span className="font-semibold capitalize">{preset.name}</span>
                  <span className="text-[10px] opacity-85 font-mono tabular-nums">
                    {preset.valueEm === 0 ? '0em' : `+${preset.valueEm}em`}
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      );
    }
  }
};
