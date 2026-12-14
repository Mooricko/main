import { FontFamily, HighlightColor, LetterSpacingPreset, ThemeId } from '../types';

export const LETTER_SPACING_PRESETS: Record<
  LetterSpacingPreset,
  {
    name: string;
    description: string;
    valueEm: number;
  }
> = {
  compact: {
    name: 'Compact',
    description: 'Tighter character tracking (0em)',
    valueEm: 0,
  },
  comfortable: {
    name: 'Comfortable',
    description: 'Balanced reading tracking (0.02em)',
    valueEm: 0.02,
  },
  generous: {
    name: 'Generous',
    description: 'Wide dyslexia-friendly tracking (0.06em)',
    valueEm: 0.06,
  },
};

export function resolveLetterSpacingPreset(settings?: {
  letterSpacingPreset?: LetterSpacingPreset;
  letterSpacing?: number;
}): LetterSpacingPreset {
  if (
    settings?.letterSpacingPreset &&
    settings.letterSpacingPreset in LETTER_SPACING_PRESETS
  ) {
    return settings.letterSpacingPreset;
  }
  if (typeof settings?.letterSpacing === 'number' && !isNaN(settings.letterSpacing)) {
    if (settings.letterSpacing <= 0.005) return 'compact';
    if (settings.letterSpacing >= 0.04) return 'generous';
  }
  return 'comfortable';
}

export function resolveLetterSpacingEm(settings?: {
  letterSpacingPreset?: LetterSpacingPreset;
  letterSpacing?: number;
}): number {
  if (
    settings?.letterSpacingPreset &&
    settings.letterSpacingPreset in LETTER_SPACING_PRESETS
  ) {
    return LETTER_SPACING_PRESETS[settings.letterSpacingPreset].valueEm;
  }
  if (typeof settings?.letterSpacing === 'number' && !isNaN(settings.letterSpacing)) {
    return settings.letterSpacing;
  }
  return LETTER_SPACING_PRESETS.comfortable.valueEm;
}

export type ThemeConfig = {
  id: ThemeId;
  name: string;
  isLight: boolean;
  bgClass: string;
  cardBgClass: string;
  borderClass: string;
  textPrimary: string;
  textMuted: string;
  textMutedHex: string;
  placeholderClass: string;
  accentSurface: string;
  switcherTrackClass: string;
  inputBg: string;
  inputFieldClass: string;
  sliderTrack: string;
  hexBg: string;
  hexCardBg: string;
  hexAccentSurface: string;
  hexInputBg: string;
  hexSwitcherTrack: string;
  hexTextPrimary: string;
  hexPlaceholder: string;
};

export const THEME_CONFIGS: Record<ThemeId, ThemeConfig> = {
  midnight: {
    id: 'midnight',
    name: 'Midnight Dark',
    isLight: false,
    bgClass: 'bg-[#0b0f17]',
    cardBgClass: 'bg-[#151c28]',
    borderClass: 'border-[#263345]',
    textPrimary: 'text-slate-100',
    textMuted: 'text-slate-400',
    textMutedHex: '#94a3b8',
    placeholderClass: 'placeholder:text-slate-400',
    accentSurface: 'bg-[#1e293b]',
    switcherTrackClass: 'bg-[#0f172a] border-[#263345]',
    inputBg: 'bg-[#0f172a]',
    inputFieldClass: 'bg-[#0f172a] border-[#334155] text-slate-100 placeholder:text-slate-400 hover:border-slate-500',
    sliderTrack: 'bg-slate-700',
    hexBg: '#0b0f17',
    hexCardBg: '#151c28',
    hexAccentSurface: '#1e293b',
    hexInputBg: '#0f172a',
    hexSwitcherTrack: '#0f172a',
    hexTextPrimary: '#f1f5f9',
    hexPlaceholder: '#94a3b8',
  },
  oled: {
    id: 'oled',
    name: 'OLED Black',
    isLight: false,
    bgClass: 'bg-black',
    cardBgClass: 'bg-[#111111]',
    borderClass: 'border-[#27272a]',
    textPrimary: 'text-white',
    textMuted: 'text-zinc-400',
    textMutedHex: '#a1a1aa',
    placeholderClass: 'placeholder:text-zinc-400',
    accentSurface: 'bg-[#18181b]',
    switcherTrackClass: 'bg-[#09090b] border-[#27272a]',
    inputBg: 'bg-[#09090b]',
    inputFieldClass: 'bg-[#09090b] border-[#3f3f46] text-white placeholder:text-zinc-400 hover:border-zinc-500',
    sliderTrack: 'bg-zinc-800',
    hexBg: '#000000',
    hexCardBg: '#111111',
    hexAccentSurface: '#18181b',
    hexInputBg: '#09090b',
    hexSwitcherTrack: '#09090b',
    hexTextPrimary: '#ffffff',
    hexPlaceholder: '#a1a1aa',
  },
  sepia: {
    id: 'sepia',
    name: 'Warm Sepia',
    isLight: true,
    bgClass: 'bg-[#fbf6ec]',
    cardBgClass: 'bg-[#f3ebd9]',
    borderClass: 'border-[#d6c2a5]',
    textPrimary: 'text-[#2b2118]',
    textMuted: 'text-[#574636]',
    textMutedHex: '#574636',
    placeholderClass: 'placeholder:text-[#574636]',
    accentSurface: 'bg-[#ebe0cb]',
    switcherTrackClass: 'bg-[#ebe0cb] border-[#d6c2a5]',
    inputBg: 'bg-[#fbf6ec]',
    inputFieldClass: 'bg-[#fbf6ec] border-[#cbb495] text-[#2b2118] placeholder:text-[#574636] hover:border-[#b59c79]',
    sliderTrack: 'bg-[#d8c5ab]',
    hexBg: '#fbf6ec',
    hexCardBg: '#f3ebd9',
    hexAccentSurface: '#ebe0cb',
    hexInputBg: '#fbf6ec',
    hexSwitcherTrack: '#ebe0cb',
    hexTextPrimary: '#2b2118',
    hexPlaceholder: '#574636',
  },
  nordic: {
    id: 'nordic',
    name: 'Nordic Slate',
    isLight: false,
    bgClass: 'bg-[#181f2a]',
    cardBgClass: 'bg-[#222b3a]',
    borderClass: 'border-[#354359]',
    textPrimary: 'text-slate-100',
    textMuted: 'text-slate-300',
    textMutedHex: '#cbd5e1',
    placeholderClass: 'placeholder:text-slate-300',
    accentSurface: 'bg-[#2b374a]',
    switcherTrackClass: 'bg-[#181f2a] border-[#354359]',
    inputBg: 'bg-[#1b2330]',
    inputFieldClass: 'bg-[#1b2330] border-[#42526b] text-slate-100 placeholder:text-slate-300 hover:border-slate-400',
    sliderTrack: 'bg-slate-700',
    hexBg: '#181f2a',
    hexCardBg: '#222b3a',
    hexAccentSurface: '#2b374a',
    hexInputBg: '#1b2330',
    hexSwitcherTrack: '#181f2a',
    hexTextPrimary: '#f1f5f9',
    hexPlaceholder: '#cbd5e1',
  },
  light: {
    id: 'light',
    name: 'Clean Light',
    isLight: true,
    bgClass: 'bg-[#f8fafc]',
    cardBgClass: 'bg-[#ffffff]',
    borderClass: 'border-[#cbd5e1]',
    textPrimary: 'text-slate-900',
    textMuted: 'text-slate-600',
    textMutedHex: '#475569',
    placeholderClass: 'placeholder:text-slate-600',
    accentSurface: 'bg-slate-100',
    switcherTrackClass: 'bg-slate-100 border-slate-200',
    inputBg: 'bg-[#f8fafc]',
    inputFieldClass: 'bg-[#f8fafc] border-slate-300 text-slate-900 placeholder:text-slate-600 hover:border-slate-400',
    sliderTrack: 'bg-slate-300',
    hexBg: '#f8fafc',
    hexCardBg: '#ffffff',
    hexAccentSurface: '#f1f5f9',
    hexInputBg: '#f8fafc',
    hexSwitcherTrack: '#f1f5f9',
    hexTextPrimary: '#0f172a',
    hexPlaceholder: '#475569',
  },
};

export type HighlightThemeTokens = {
  /** High-contrast badge / selected-pill classes (>= 4.5:1 text on rendered bg) */
  badgeClass: string;
  /** Accessible foreground text class on card/surface backgrounds */
  textClass: string;
  /** Accessible foreground hex on card/surface/badge backgrounds */
  textHex: string;
  /** Opaque or compositable badge background hex/rgba for inline styling */
  badgeBgHex: string;
  /** Badge background alpha (1 for opaque light surfaces, 0.2 for dark surfaces) */
  badgeBgAlpha: number;
  /** Badge border color */
  badgeBorderHex: string;
  /** Accessible solid filled button background (>= 4.8:1 with solidTextHex) */
  solidBgHex: string;
  /** Accessible solid filled button foreground */
  solidTextHex: string;
};

type HighlightPaletteSpec = {
  name: string;
  textClass: string;
  bgBadge: string;
  borderClass: string;
  dotClass: string;
  hex: string;
  solidBgHex: string;
  dark: Omit<HighlightThemeTokens, 'solidBgHex' | 'solidTextHex'>;
  light: Omit<HighlightThemeTokens, 'solidBgHex' | 'solidTextHex'>;
};

export const HIGHLIGHT_COLORS: Record<HighlightColor, HighlightPaletteSpec> = {
  red: {
    name: 'Crimson Red',
    textClass: 'text-red-500 font-bold',
    bgBadge: 'bg-red-500/20 text-red-300 border-red-400/40',
    borderClass: 'border-red-500',
    dotClass: 'bg-red-500',
    hex: '#ef4444',
    solidBgHex: '#dc2626',
    dark: {
      badgeClass: 'bg-red-500/20 text-red-300 border-red-400/40',
      textClass: 'text-red-300',
      textHex: '#fca5a5',
      badgeBgHex: '#ef4444',
      badgeBgAlpha: 0.2,
      badgeBorderHex: 'rgba(248, 113, 113, 0.45)',
    },
    light: {
      badgeClass: 'bg-red-50 text-red-700 border-red-300',
      textClass: 'text-red-700',
      textHex: '#b91c1c',
      badgeBgHex: '#fef2f2',
      badgeBgAlpha: 1,
      badgeBorderHex: '#fca5a5',
    },
  },
  amber: {
    name: 'Amber Gold',
    textClass: 'text-amber-500 font-bold',
    bgBadge: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
    borderClass: 'border-amber-500',
    dotClass: 'bg-amber-500',
    hex: '#f59e0b',
    solidBgHex: '#b45309',
    dark: {
      badgeClass: 'bg-amber-500/20 text-amber-300 border-amber-400/40',
      textClass: 'text-amber-300',
      textHex: '#fcd34d',
      badgeBgHex: '#f59e0b',
      badgeBgAlpha: 0.2,
      badgeBorderHex: 'rgba(251, 191, 36, 0.45)',
    },
    light: {
      badgeClass: 'bg-amber-50 text-amber-800 border-amber-300',
      textClass: 'text-amber-800',
      textHex: '#92400e',
      badgeBgHex: '#fffbeb',
      badgeBgAlpha: 1,
      badgeBorderHex: '#fcd34d',
    },
  },
  emerald: {
    name: 'Emerald Green',
    textClass: 'text-emerald-500 font-bold',
    bgBadge: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
    borderClass: 'border-emerald-500',
    dotClass: 'bg-emerald-500',
    hex: '#10b981',
    solidBgHex: '#047857',
    dark: {
      badgeClass: 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40',
      textClass: 'text-emerald-300',
      textHex: '#6ee7b7',
      badgeBgHex: '#10b981',
      badgeBgAlpha: 0.2,
      badgeBorderHex: 'rgba(52, 211, 153, 0.45)',
    },
    light: {
      badgeClass: 'bg-emerald-50 text-emerald-800 border-emerald-300',
      textClass: 'text-emerald-800',
      textHex: '#065f46',
      badgeBgHex: '#ecfdf5',
      badgeBgAlpha: 1,
      badgeBorderHex: '#6ee7b7',
    },
  },
  blue: {
    name: 'Electric Blue',
    textClass: 'text-blue-500 font-bold',
    bgBadge: 'bg-blue-500/20 text-blue-300 border-blue-400/40',
    borderClass: 'border-blue-500',
    dotClass: 'bg-blue-500',
    hex: '#3b82f6',
    solidBgHex: '#1d4ed8',
    dark: {
      badgeClass: 'bg-blue-500/20 text-blue-300 border-blue-400/40',
      textClass: 'text-blue-300',
      textHex: '#93c5fd',
      badgeBgHex: '#3b82f6',
      badgeBgAlpha: 0.2,
      badgeBorderHex: 'rgba(96, 165, 250, 0.45)',
    },
    light: {
      badgeClass: 'bg-blue-50 text-blue-700 border-blue-300',
      textClass: 'text-blue-700',
      textHex: '#1d4ed8',
      badgeBgHex: '#eff6ff',
      badgeBgAlpha: 1,
      badgeBorderHex: '#93c5fd',
    },
  },
  purple: {
    name: 'Neon Violet',
    textClass: 'text-purple-500 font-bold',
    bgBadge: 'bg-purple-500/20 text-purple-300 border-purple-400/40',
    borderClass: 'border-purple-500',
    dotClass: 'bg-purple-500',
    hex: '#a855f7',
    solidBgHex: '#7e22ce',
    dark: {
      badgeClass: 'bg-purple-500/20 text-purple-300 border-purple-400/40',
      textClass: 'text-purple-300',
      textHex: '#d8b4fe',
      badgeBgHex: '#a855f7',
      badgeBgAlpha: 0.2,
      badgeBorderHex: 'rgba(192, 132, 252, 0.45)',
    },
    light: {
      badgeClass: 'bg-purple-50 text-purple-700 border-purple-300',
      textClass: 'text-purple-700',
      textHex: '#7e22ce',
      badgeBgHex: '#faf5ff',
      badgeBgAlpha: 1,
      badgeBorderHex: '#d8b4fe',
    },
  },
  cyan: {
    name: 'Vivid Cyan',
    textClass: 'text-cyan-500 font-bold',
    bgBadge: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40',
    borderClass: 'border-cyan-500',
    dotClass: 'bg-cyan-500',
    hex: '#06b6d4',
    solidBgHex: '#0e7490',
    dark: {
      badgeClass: 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40',
      textClass: 'text-cyan-300',
      textHex: '#67e8f9',
      badgeBgHex: '#06b6d4',
      badgeBgAlpha: 0.2,
      badgeBorderHex: 'rgba(34, 211, 238, 0.45)',
    },
    light: {
      badgeClass: 'bg-cyan-50 text-cyan-800 border-cyan-300',
      textClass: 'text-cyan-800',
      textHex: '#155e75',
      badgeBgHex: '#ecfeff',
      badgeBgAlpha: 1,
      badgeBorderHex: '#67e8f9',
    },
  },
};

export type SemanticTone = 'red' | 'amber' | 'emerald' | 'blue' | 'indigo' | 'purple' | 'cyan' | 'neutral';

export function getHighlightThemeTokens(
  colorId: HighlightColor | string | undefined,
  themeId: ThemeId | string | undefined
): HighlightThemeTokens {
  const palette = getHighlight(colorId);
  const theme = getTheme(themeId);
  const variant = theme.isLight ? palette.light : palette.dark;
  return {
    ...variant,
    solidBgHex: palette.solidBgHex,
    solidTextHex: '#ffffff',
  };
}

/**
 * Resolve accessible highlight tokens given a hex value (e.g. from legacy props) and ThemeConfig.
 */
export function resolveHighlightTokensFromHex(
  highlightHex: string | undefined,
  theme: ThemeConfig
): HighlightThemeTokens {
  const normalized = (highlightHex || '').toLowerCase();
  const matchedEntry = (Object.entries(HIGHLIGHT_COLORS) as [HighlightColor, HighlightPaletteSpec][]).find(
    ([, spec]) => spec.hex.toLowerCase() === normalized || spec.solidBgHex.toLowerCase() === normalized
  );
  return getHighlightThemeTokens(matchedEntry ? matchedEntry[0] : 'red', theme.id);
}

/**
 * Returns WCAG AA (>= 4.5:1) chip classes for semantic badges in both light/sepia and dark themes.
 */
export function getSemanticChipClass(tone: SemanticTone, isLight: boolean): string {
  switch (tone) {
    case 'red':
      return isLight
        ? 'bg-red-50 text-red-700 border-red-300'
        : 'bg-red-500/20 text-red-300 border-red-400/40';
    case 'amber':
      return isLight
        ? 'bg-amber-50 text-amber-800 border-amber-300'
        : 'bg-amber-500/20 text-amber-300 border-amber-400/40';
    case 'emerald':
      return isLight
        ? 'bg-emerald-50 text-emerald-800 border-emerald-300'
        : 'bg-emerald-500/20 text-emerald-300 border-emerald-400/40';
    case 'blue':
      return isLight
        ? 'bg-blue-50 text-blue-700 border-blue-300'
        : 'bg-blue-500/20 text-blue-300 border-blue-400/40';
    case 'indigo':
      return isLight
        ? 'bg-indigo-50 text-indigo-700 border-indigo-300'
        : 'bg-indigo-500/20 text-indigo-300 border-indigo-400/40';
    case 'purple':
      return isLight
        ? 'bg-purple-50 text-purple-700 border-purple-300'
        : 'bg-purple-500/20 text-purple-300 border-purple-400/40';
    case 'cyan':
      return isLight
        ? 'bg-cyan-50 text-cyan-800 border-cyan-300'
        : 'bg-cyan-500/20 text-cyan-300 border-cyan-400/40';
    case 'neutral':
    default:
      return isLight
        ? 'bg-slate-100 text-slate-700 border-slate-300'
        : 'bg-slate-800 text-slate-200 border-slate-700';
  }
}

export const FONT_CONFIGS: Record<FontFamily, {
  name: string;
  description: string;
  className: string;
}> = {
  lexend: {
    name: 'Lexend',
    description: 'Scientifically designed for reading fluency',
    className: 'font-lexend',
  },
  atkinson: {
    name: 'Atkinson Hyperlegible',
    description: 'High character distinction by Braille Institute',
    className: 'font-atkinson',
  },
  jetbrains: {
    name: 'JetBrains Mono',
    description: 'Clean fixed-pitch monospace',
    className: 'font-jetbrains',
  },
  newsreader: {
    name: 'Newsreader Serif',
    description: 'Refined editorial typography',
    className: 'font-newsreader',
  },
  jakarta: {
    name: 'Plus Jakarta Sans',
    description: 'Crisp geometric modern sans',
    className: 'font-jakarta',
  },
  vazirmatn: {
    name: 'Vazirmatn (فارسی)',
    description: 'Premier typography designed for Persian & Arabic',
    className: 'font-vazirmatn',
  },
};

/**
 * Safe Theme Getter with fallback to 'midnight'
 */
export function getTheme(themeId?: string): ThemeConfig {
  if (themeId && themeId in THEME_CONFIGS) {
    return THEME_CONFIGS[themeId as ThemeId];
  }
  return THEME_CONFIGS.midnight;
}

/**
 * Safe Highlight Color Getter with fallback to 'red'
 */
export function getHighlight(colorId?: string): HighlightPaletteSpec {
  if (colorId && colorId in HIGHLIGHT_COLORS) {
    return HIGHLIGHT_COLORS[colorId as HighlightColor];
  }
  return HIGHLIGHT_COLORS.red;
}

/**
 * Check if the theme is dark (sepia and light are light themes)
 */
export function isDarkTheme(themeId: ThemeId): boolean {
  return !getTheme(themeId).isLight;
}

/**
 * Toggle between Dark and Light mode
 */
export function toggleDarkLightTheme(currentTheme: ThemeId): ThemeId {
  return currentTheme === 'light' ? 'midnight' : 'light';
}

export interface HighlightGradient {
  start: string;
  end: string;
  text: string;
  glow: string;
}

/**
 * Returns a rich colored gradient configuration for the floating highlight pill/oval
 */
export function getHighlightGradient(markerColor: string): HighlightGradient {
  const normalized = (markerColor || '').toLowerCase();

  if (normalized.includes('ef4444') || normalized.includes('red') || normalized.includes('crimson')) {
    return {
      start: '#ff4d6d',
      end: '#f43f5e',
      text: '#ffffff',
      glow: 'rgba(244, 63, 94, 0.45)',
    };
  }
  if (normalized.includes('f59e0b') || normalized.includes('amber') || normalized.includes('facc15') || normalized.includes('gold')) {
    return {
      start: '#fde047',
      end: '#f59e0b',
      text: '#0f172a',
      glow: 'rgba(245, 158, 11, 0.45)',
    };
  }
  if (normalized.includes('10b981') || normalized.includes('emerald') || normalized.includes('green')) {
    return {
      start: '#34d399',
      end: '#059669',
      text: '#ffffff',
      glow: 'rgba(16, 185, 129, 0.45)',
    };
  }
  if (normalized.includes('3b82f6') || normalized.includes('blue')) {
    return {
      start: '#60a5fa',
      end: '#2563eb',
      text: '#ffffff',
      glow: 'rgba(59, 130, 246, 0.45)',
    };
  }
  if (normalized.includes('a855f7') || normalized.includes('purple') || normalized.includes('violet')) {
    return {
      start: '#c084fc',
      end: '#7c3aed',
      text: '#ffffff',
      glow: 'rgba(168, 85, 247, 0.45)',
    };
  }
  if (normalized.includes('06b6d4') || normalized.includes('cyan')) {
    return {
      start: '#22d3ee',
      end: '#0891b2',
      text: '#0f172a',
      glow: 'rgba(6, 182, 212, 0.45)',
    };
  }

  return {
    start: markerColor,
    end: `${markerColor}dd`,
    text: '#ffffff',
    glow: `${markerColor}40`,
  };
}

