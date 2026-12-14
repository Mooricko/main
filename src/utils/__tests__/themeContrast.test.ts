import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  THEME_CONFIGS,
  HIGHLIGHT_COLORS,
  getTheme,
  getHighlightThemeTokens,
  resolveHighlightTokensFromHex,
} from '../themeStyles';
import { Header } from '../../components/Header';
import { SpeedSliderToggle } from '../../components/SpeedSliderToggle';
import { InputHub } from '../../components/InputHub/InputHub';
import { DEFAULT_READER_SETTINGS } from '../../store/readerReducer';
import { HighlightColor, ReaderSettings, ThemeId } from '../../types';

const ALL_THEMES: ThemeId[] = ['midnight', 'oled', 'sepia', 'nordic', 'light'];
const ALL_HIGHLIGHTS: HighlightColor[] = ['red', 'amber', 'emerald', 'blue', 'purple', 'cyan'];

interface RGB {
  r: number;
  g: number;
  b: number;
}

function parseHex(hex: string): RGB {
  const clean = hex.trim().replace(/^#/, '');
  assert.equal(clean.length, 6, `Expected 6-char hex color, got "${hex}"`);
  return {
    r: parseInt(clean.slice(0, 2), 16),
    g: parseInt(clean.slice(2, 4), 16),
    b: parseInt(clean.slice(4, 6), 16),
  };
}

function toHex({ r, g, b }: RGB): string {
  const clamp = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return (
    '#' +
    [clamp(r), clamp(g), clamp(b)]
      .map((v) => v.toString(16).padStart(2, '0'))
      .join('')
  );
}

function compositeOver(fgHex: string, alpha: number, bgHex: string): string {
  if (alpha >= 1) return fgHex;
  const fg = parseHex(fgHex);
  const bg = parseHex(bgHex);
  return toHex({
    r: fg.r * alpha + bg.r * (1 - alpha),
    g: fg.g * alpha + bg.g * (1 - alpha),
    b: fg.b * alpha + bg.b * (1 - alpha),
  });
}

function relativeLuminance(hex: string): number {
  const { r, g, b } = parseHex(hex);
  const toLinear = (c: number) => {
    const s = c / 255;
    return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
  };
  return 0.2126 * toLinear(r) + 0.7152 * toLinear(g) + 0.0722 * toLinear(b);
}

function contrastRatio(fgHex: string, bgHex: string): number {
  const l1 = relativeLuminance(fgHex);
  const l2 = relativeLuminance(bgHex);
  const lighter = Math.max(l1, l2);
  const darker = Math.min(l1, l2);
  return (lighter + 0.05) / (darker + 0.05);
}

function buildSettings(theme: ThemeId, highlightColor: HighlightColor = 'red'): ReaderSettings {
  return {
    ...DEFAULT_READER_SETTINGS,
    theme,
    highlightColor,
  };
}

test('Primary, muted, and placeholder text reach >= 4.5:1 across all 5 themes and surfaces', () => {
  for (const themeId of ALL_THEMES) {
    const theme = THEME_CONFIGS[themeId];
    const surfaces: Array<[string, string]> = [
      ['hexBg', theme.hexBg],
      ['hexCardBg', theme.hexCardBg],
      ['hexAccentSurface', theme.hexAccentSurface],
      ['hexInputBg', theme.hexInputBg],
      ['hexSwitcherTrack', theme.hexSwitcherTrack],
    ];

    for (const [surfaceName, bgHex] of surfaces) {
      const primaryRatio = contrastRatio(theme.hexTextPrimary, bgHex);
      assert.ok(
        primaryRatio >= 4.5,
        `[${themeId}] primary text ${theme.hexTextPrimary} on ${surfaceName} (${bgHex}) is ${primaryRatio.toFixed(2)}:1 (< 4.5:1)`
      );

      const mutedRatio = contrastRatio(theme.textMutedHex, bgHex);
      assert.ok(
        mutedRatio >= 4.5,
        `[${themeId}] muted text ${theme.textMutedHex} on ${surfaceName} (${bgHex}) is ${mutedRatio.toFixed(2)}:1 (< 4.5:1)`
      );
    }

    const placeholderOnInput = contrastRatio(theme.hexPlaceholder, theme.hexInputBg);
    assert.ok(
      placeholderOnInput >= 4.5,
      `[${themeId}] placeholder ${theme.hexPlaceholder} on hexInputBg (${theme.hexInputBg}) is ${placeholderOnInput.toFixed(2)}:1 (< 4.5:1)`
    );

    const placeholderOnCard = contrastRatio(theme.hexPlaceholder, theme.hexCardBg);
    assert.ok(
      placeholderOnCard >= 4.5,
      `[${themeId}] placeholder ${theme.hexPlaceholder} on hexCardBg (${theme.hexCardBg}) is ${placeholderOnCard.toFixed(2)}:1 (< 4.5:1)`
    );
  }
});

test('Selected mode badges, highlight text, and solid buttons reach >= 4.5:1 across all 5 themes x 6 highlight colors', () => {
  for (const themeId of ALL_THEMES) {
    const theme = getTheme(themeId);
    for (const colorId of ALL_HIGHLIGHTS) {
      const tokens = getHighlightThemeTokens(colorId, themeId);

      // 1. Selected badge text composited on each host surface (mode switcher, sidebar tabs, speed badge, Choose file)
      const hostSurfaces: Array<[string, string]> = [
        ['hexSwitcherTrack', theme.hexSwitcherTrack],
        ['hexCardBg', theme.hexCardBg],
        ['hexBg', theme.hexBg],
        ['hexInputBg', theme.hexInputBg],
      ];

      for (const [surfaceName, hostBg] of hostSurfaces) {
        const renderedBadgeBg = compositeOver(tokens.badgeBgHex, tokens.badgeBgAlpha, hostBg);
        const badgeRatio = contrastRatio(tokens.textHex, renderedBadgeBg);
        assert.ok(
          badgeRatio >= 4.5,
          `[${themeId}/${colorId}] badge text ${tokens.textHex} on composited ${surfaceName} (${renderedBadgeBg}) is ${badgeRatio.toFixed(2)}:1 (< 4.5:1)`
        );
      }

      // 2. Highlight accent text directly on page/card/input surfaces (RSVP ORP letter, active speed preset, links)
      for (const [surfaceName, bgHex] of [
        ['hexBg', theme.hexBg],
        ['hexCardBg', theme.hexCardBg],
        ['hexInputBg', theme.hexInputBg],
      ] as const) {
        const textRatio = contrastRatio(tokens.textHex, bgHex);
        assert.ok(
          textRatio >= 4.5,
          `[${themeId}/${colorId}] highlight text ${tokens.textHex} on ${surfaceName} (${bgHex}) is ${textRatio.toFixed(2)}:1 (< 4.5:1)`
        );
      }

      // 3. Solid filled CTA button / speed thumb (white text on solidBgHex)
      const solidRatio = contrastRatio(tokens.solidTextHex, tokens.solidBgHex);
      assert.ok(
        solidRatio >= 4.5,
        `[${themeId}/${colorId}] solid button ${tokens.solidTextHex} on ${tokens.solidBgHex} is ${solidRatio.toFixed(2)}:1 (< 4.5:1)`
      );

      // 4. resolveHighlightTokensFromHex maps raw spec hex cleanly
      const resolved = resolveHighlightTokensFromHex(HIGHLIGHT_COLORS[colorId].hex, theme);
      assert.equal(resolved.textHex, tokens.textHex);
      assert.equal(resolved.solidBgHex, tokens.solidBgHex);
    }
  }
});

test('Header mode switcher renders accessible selected mode label without stacked translucent dark tracks', () => {
  for (const themeId of ALL_THEMES) {
    const settings = buildSettings(themeId, 'red');
    const html = renderToStaticMarkup(
      React.createElement(Header, {
        settings,
        onUpdateSettings: () => {},
        viewMode: 'rsvp',
        onToggleViewMode: () => {},
        onOpenSidebar: () => {},
        onOpenTextInput: () => {},
        onOpenSettings: () => {},
        onOpenShortcuts: () => {},
        onOpenStatsModal: () => {},
        isFullscreen: false,
        onToggleFullscreen: () => {},
        currentTitle: 'Sample Article',
      })
    );

    assert.ok(
      !html.includes('bg-black/20') && !html.includes('bg-black/10'),
      `[${themeId}] Header must not stack bg-black/10 or bg-black/20 behind mode buttons`
    );

    const expectedBadge = getHighlightThemeTokens('red', themeId).badgeClass;
    assert.ok(
      html.includes(expectedBadge),
      `[${themeId}] Selected mode label should use accessible badge class "${expectedBadge}"`
    );
  }
});

test('SpeedSliderToggle renders theme-aware preset labels and accessible WPM badge in all themes', () => {
  for (const themeId of ALL_THEMES) {
    const theme = getTheme(themeId);
    const tokens = getHighlightThemeTokens('red', themeId);
    const html = renderToStaticMarkup(
      React.createElement(SpeedSliderToggle, {
        wpm: 320,
        onWpmChange: () => {},
        highlightHex: HIGHLIGHT_COLORS.red.hex,
        theme,
        isSmartPaceEnabled: true,
        isDriftEnabled: true,
      })
    );

    assert.ok(
      html.includes(tokens.badgeClass),
      `[${themeId}] Speed target WPM badge should use "${tokens.badgeClass}"`
    );
    assert.ok(
      html.includes(`color:${tokens.textHex}`) || html.includes(`color: ${tokens.textHex}`),
      `[${themeId}] Closest speed preset label should use accessible textHex "${tokens.textHex}"`
    );
    if (theme.isLight) {
      assert.ok(
        !html.includes('#94a3b8'),
        `[${themeId}] Light/Sepia SpeedSliderToggle must not use low-contrast #94a3b8 preset labels`
      );
      assert.ok(
        !html.includes('text-indigo-300') && !html.includes('text-cyan-300'),
        `[${themeId}] Light/Sepia SpeedSliderToggle must not use dark-only pastel chip text`
      );
    }
  }
});

test('InputHub import fields use high-contrast foreground and placeholder colors in Midnight and Clean Light', () => {
  for (const themeId of ALL_THEMES) {
    const settings = buildSettings(themeId, 'red');
    const theme = getTheme(themeId);
    const html = renderToStaticMarkup(
      React.createElement(InputHub, {
        settings,
        currentText: '',
        currentTitle: '',
        onImportDocument: () => {},
      })
    );

    assert.ok(
      !html.includes('placeholder-slate-500'),
      `[${themeId}] InputHub must not use low-contrast placeholder-slate-500`
    );
    assert.ok(
      html.includes(theme.placeholderClass),
      `[${themeId}] InputHub inputs should include "${theme.placeholderClass}"`
    );
    if (theme.isLight) {
      assert.ok(
        !html.includes('text-slate-200') && !html.includes('text-slate-300'),
        `[${themeId}] Light/Sepia InputHub must not render dark-only text-slate-200/300 labels`
      );
    }
  }
});
