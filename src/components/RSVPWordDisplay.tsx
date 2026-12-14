import React, { useLayoutEffect, useRef, useState } from 'react';
import { HighlightedWordParts, ReaderSettings } from '../types';
import {
  ThemeConfig,
  resolveLetterSpacingEm,
  resolveHighlightTokensFromHex,
} from '../utils/themeStyles';
import { calculateWordDelayMs } from '../utils/textParser';
import { HorizontalRSVPReel } from './HorizontalRSVPReel';

export interface RSVPWordDisplayProps {
  currentWord: HighlightedWordParts;
  currentIndex: number;
  allWords?: HighlightedWordParts[];
  getWordAt?: (index: number) => HighlightedWordParts | undefined;
  totalWords?: number;
  isPlaying: boolean;
  settings: ReaderSettings;
  theme: ThemeConfig;
  highlight: { hex: string; bgBadge: string };
  font: { className: string };
  onIndexChange?: (index: number) => void;
}

const MIN_AUTO_FIT_FONT_PX = 16;
const HORIZONTAL_SAFE_PADDING_PX = 16;

export const RSVPWordDisplay: React.FC<RSVPWordDisplayProps> = ({
  currentWord,
  currentIndex,
  allWords = [],
  getWordAt,
  totalWords,
  isPlaying,
  settings,
  theme,
  highlight,
  font,
  onIndexChange,
}) => {
  // Refs for standard RSVP display
  const containerRef = useRef<HTMLDivElement>(null);
  const standardWordRef = useRef<HTMLDivElement>(null);
  const standardHighlightRef = useRef<HTMLSpanElement>(null);
  const [standardOffset, setStandardOffset] = useState<number>(0);
  const [containerWidth, setContainerWidth] = useState<number>(0);

  // Track container width resizes (viewport rotation, narrow mobile, sidebar changes)
  useLayoutEffect(() => {
    const containerEl = containerRef.current;
    if (!containerEl) return;

    const updateWidth = () => {
      const nextWidth = containerEl.clientWidth;
      setContainerWidth((prev) => (prev !== nextWidth ? nextWidth : prev));
    };

    updateWidth();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateWidth);
      observer.observe(containerEl);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateWidth);
    return () => window.removeEventListener('resize', updateWidth);
  }, []);

  // Helper to compute middle offset for highlighted letters relative to word center
  const computeMiddleOffset = (wordEl: HTMLElement | null, hlEl: HTMLElement | null): number => {
    if (!wordEl || !hlEl) return 0;
    const wordRect = wordEl.getBoundingClientRect();
    const hlRect = hlEl.getBoundingClientRect();
    if (wordRect.width === 0 || hlRect.width === 0) {
      const wordCenter = wordEl.offsetWidth / 2;
      const hlCenter = hlEl.offsetLeft + hlEl.offsetWidth / 2;
      return wordCenter - hlCenter;
    }
    const wordCenter = wordRect.left + wordRect.width / 2;
    const hlCenter = hlRect.left + hlRect.width / 2;
    return wordCenter - hlCenter;
  };

  // Synchronously fit oversized words inside the available width AND clamp optical center offset
  // so no part of the word clips horizontally on narrow (320px/390px) or short (844x390) viewports.
  useLayoutEffect(() => {
    const containerEl = containerRef.current;
    const wordEl = standardWordRef.current;
    const hlEl = standardHighlightRef.current;

    if (!wordEl) return;

    // Reset inline font-size override before measuring against container base size
    wordEl.style.fontSize = '';

    const availableWidth = containerEl
      ? Math.max(120, containerEl.clientWidth - HORIZONTAL_SAFE_PADDING_PX)
      : 0;

    if (availableWidth > 0) {
      const measuredWidth = wordEl.scrollWidth || wordEl.getBoundingClientRect().width;
      if (measuredWidth > availableWidth) {
        const computedPx = parseFloat(window.getComputedStyle(wordEl).fontSize) || settings.fontSize;
        const fittedPx = Math.max(
          MIN_AUTO_FIT_FONT_PX,
          Math.floor(computedPx * (availableWidth / measuredWidth) * 0.98)
        );
        wordEl.style.fontSize = `${fittedPx}px`;
      }
    }

    const rawOffset = settings.opticalCenterLock ? computeMiddleOffset(wordEl, hlEl) : 0;

    let clampedOffset = rawOffset;
    if (availableWidth > 0) {
      const finalWordWidth = wordEl.scrollWidth || wordEl.getBoundingClientRect().width;
      const maxShift = Math.max(0, (availableWidth - finalWordWidth) / 2);
      clampedOffset = Math.max(-maxShift, Math.min(maxShift, rawOffset));
    }

    setStandardOffset(clampedOffset);

    const offsetTransform = clampedOffset !== 0 ? `translateX(${clampedOffset}px)` : 'translateX(0px)';
    wordEl.style.setProperty('--rsvp-offset', offsetTransform);
    wordEl.style.transform = offsetTransform;
  }, [
    currentIndex,
    containerWidth,
    settings.opticalCenterLock,
    settings.fontSize,
    settings.fontFamily,
    settings.letterSpacing,
    settings.letterSpacingPreset,
    currentWord.original,
    currentWord.beforeHighlight,
    currentWord.highlightedText,
    currentWord.afterHighlight,
  ]);

  // Calculate gentle fade duration for standard mode
  const standardDelay = calculateWordDelayMs(
    currentWord,
    settings.wpm,
    settings.smartPunctuationPause
  );
  const isFadingZoom = settings.fadingZoomEntrance !== false;
  const fadeDurationMs = isPlaying
    ? Math.min(140, Math.max(isFadingZoom ? 60 : 50, standardDelay * 0.28))
    : (isFadingZoom ? 180 : 160);

  // Multi-Word Horizontal Looping Reel (1, 3, or 5 Words Aligned Horizontally with GSAP Swipe)
  if (settings.chunkSize && settings.chunkSize > 1) {
    return (
      <HorizontalRSVPReel
        words={allWords && allWords.length > 0 ? allWords : [currentWord]}
        getWordAt={getWordAt}
        totalWords={totalWords}
        currentIndex={currentIndex}
        chunkSize={settings.chunkSize as 1 | 3 | 5}
        isPlaying={isPlaying}
        settings={settings}
        theme={theme}
        highlight={highlight}
        font={font}
        onIndexChange={onIndexChange}
      />
    );
  }

  const highlightTokens = resolveHighlightTokensFromHex(highlight.hex, theme);

  // Standard RSVP Mode (Comfortable CSS Fade-In Animation)
  return (
    <div
      ref={containerRef}
      id="rsvp-word-display"
      className={`relative w-full max-w-full px-2 flex items-baseline justify-center tracking-normal overflow-visible ${
        currentWord.isRtl && settings.fontFamily !== 'vazirmatn' ? 'font-vazirmatn' : font.className
      }`}
      style={{
        fontSize: `min(${settings.fontSize}px, 11.5vw, 13.5vh)`,
        lineHeight: 1.2,
        letterSpacing: `${resolveLetterSpacingEm(settings)}em`,
      }}
    >
      <div
        key={currentIndex}
        ref={standardWordRef}
        dir={currentWord.isRtl ? 'rtl' : 'ltr'}
        className={`inline-block text-center whitespace-nowrap will-change-transform ${
          isFadingZoom ? 'animate-rsvp-fade-zoom' : 'animate-rsvp-fade-in'
        }`}
        style={{
          transform:
            settings.opticalCenterLock && standardOffset !== 0
              ? `translateX(${standardOffset}px)`
              : undefined,
          animationDuration: `${fadeDurationMs}ms`,
        }}
      >
        <span className={theme.textPrimary}>{currentWord.prefixPunct + currentWord.beforeHighlight}</span>
        <span
          ref={standardHighlightRef}
          className={
            currentWord.isRtl
              ? 'font-bold transition-colors'
              : 'font-bold px-[0.5px] transition-colors'
          }
          style={{ color: highlightTokens.textHex }}
        >
          {currentWord.highlightedText}
        </span>
        <span className={theme.textPrimary}>{currentWord.afterHighlight + currentWord.suffixPunct}</span>
      </div>
    </div>
  );
};
