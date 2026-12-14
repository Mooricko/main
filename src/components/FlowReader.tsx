import React, { useEffect, useLayoutEffect, useRef, useMemo, useState, useCallback } from 'react';
import { 
  RotateCcw, 
  Eye, 
  Headphones,
  Volume2,
  VolumeX,
  Focus,
  Flame,
  Hash,
  Quote,
  Terminal,
  Info,
  Sparkles,
  AlertTriangle,
  ChevronUp,
  ChevronDown,
} from 'lucide-react';
import { HighlightedWordParts, ReaderSettings, ReadingHeatmapData, WarmupStatus } from '../types';
import {
  THEME_CONFIGS,
  HIGHLIGHT_COLORS,
  FONT_CONFIGS,
  resolveLetterSpacingEm,
  getHighlightThemeTokens,
  getSemanticChipClass,
} from '../utils/themeStyles';
import { calculateWordDelayMs } from '../utils/textParser';
import { analyzeWordSmartPace } from '../utils/smartPacing';
import { metronome } from '../utils/audioMetronome';
import { speechNarrator } from '../utils/speechNarration';
import { SpeedSliderToggle } from './SpeedSliderToggle';
import { MetallicButton } from './MetallicButton';
import { MarkerHighlight } from './MarkerHighlight';
import { ReadingHeatmapProgress } from './ReadingHeatmapProgress';
import { LayoutGroup } from 'motion/react';
import { measureDevTiming } from '../utils/performanceDiagnostics';
import { ChapterScrubber, Chapter } from './ChapterScrubber';
import { classifyFlowBlock, FlowWordItem } from '../utils/flowMarkdown';
import {
  buildParagraphLayout,
  collectMeasuredParagraphHeightUpdates,
  computeRevealScrollTop,
  computeScrollTopForParagraph,
  computeVisibleParagraphRange,
  getChunkIndicesForWordRange,
  MeasuredParagraphSample,
  ParagraphLayoutMetrics,
  RevealScrollMode,
  VisibleParagraphRange,
} from '../utils/flowVirtualization';
import {
  getNextNarrationRate,
  resolveFlowControlsState,
} from '../utils/flowControlsLayout';

import {
  ReaderDocumentHandle,
  ParagraphIndexEntry,
  DocumentStructure,
  DocumentLocationIndex,
} from '../types';

interface FlowReaderProps {
  words: HighlightedWordParts[];
  totalWords?: number;
  handle?: ReaderDocumentHandle | null;
  getWordsSlice?: (startIndex: number, count: number) => Promise<HighlightedWordParts[]>;
  currentIndex: number;
  onIndexChange: (index: number) => void;
  isPlaying: boolean;
  onTogglePlay: () => void;
  settings: ReaderSettings;
  onUpdateSettings: (updater: Partial<ReaderSettings>) => void;
  onRestart: () => void;
  onSwitchToRsvp: () => void;
  isIdle?: boolean;
  heatmapData?: ReadingHeatmapData;
  onResetHeatmap?: () => void;
  onOpenStatsModal?: () => void;
  warmupStatus?: WarmupStatus;
  onWordStep?: () => void;
  onSkipWarmup?: () => void;
  onResetWarmup?: () => void;
  onPlayPointerDown?: () => void;
}

interface ParagraphGroup {
  paragraphIndex: number;
  startWordIndex: number;
  endWordIndex: number;
  wordCount: number;
  preview?: string;
  words: Array<{ word: HighlightedWordParts; globalIndex: number }> | null;
}

const PROACTIVE_LOAD_MAX_CHUNKS = 8;
const MAX_SCROLL_CACHED_CHUNKS = 14;

/**
 * Fast binary search to find the paragraphIndex for a global word index
 * using pre-processed structural paragraph index entries.
 */
function findParagraphIndexForWord(
  paragraphs: ParagraphIndexEntry[],
  wordIndex: number
): number {
  if (!paragraphs || paragraphs.length === 0) return 0;
  let low = 0;
  let high = paragraphs.length - 1;

  while (low <= high) {
    const mid = (low + high) >> 1;
    const p = paragraphs[mid];
    if (wordIndex >= p.startWordIndex && wordIndex <= p.endWordIndex) {
      return p.paragraphIndex;
    }
    if (wordIndex < p.startWordIndex) {
      high = mid - 1;
    } else {
      low = mid + 1;
    }
  }

  if (low >= paragraphs.length) return paragraphs[paragraphs.length - 1].paragraphIndex;
  return paragraphs[Math.max(0, high)].paragraphIndex;
}

export const FlowReader: React.FC<FlowReaderProps> = ({
  words,
  totalWords: customTotalWords,
  handle,
  getWordsSlice,
  currentIndex,
  onIndexChange,
  isPlaying,
  onTogglePlay,
  settings,
  onUpdateSettings,
  onRestart,
  onSwitchToRsvp,
  isIdle = false,
  heatmapData,
  onResetHeatmap,
  onOpenStatsModal,
  warmupStatus,
  onWordStep,
  onSkipWarmup,
  onResetWarmup,
  onPlayPointerDown,
}) => {
  const theme = THEME_CONFIGS[settings.theme] || THEME_CONFIGS.midnight;
  const highlight = HIGHLIGHT_COLORS[settings.highlightColor] || HIGHLIGHT_COLORS.red;
  const highlightTokens = getHighlightThemeTokens(settings.highlightColor, settings.theme);
  const font = FONT_CONFIGS[settings.fontFamily];
  
  const effectiveTotalWords = customTotalWords !== undefined ? customTotalWords : words.length;

  const activeWordRef = useRef<HTMLSpanElement | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);
  const paragraphRefs = useRef<{ [key: number]: HTMLDivElement | null }>({});
  const groupNodeRefs = useRef<Map<number, HTMLDivElement>>(new Map());
  const timerRef = useRef<NodeJS.Timeout | null>(null);

  // Hover tracking for floating highlighter pillow and paragraph focus
  // Retains the last hovered word/paragraph when the cursor leaves until it gets the cursor again or playback advances
  const [hoveredWordIndex, setHoveredWordIndex] = useState<number | null>(null);
  const [hoveredParagraphIndex, setHoveredParagraphIndex] = useState<number | null>(null);
  const [manualControlsExpanded, setManualControlsExpanded] = useState<boolean>(false);
  const lastNonZeroVolumeRef = useRef<number>(
    settings.speechVolume && settings.speechVolume > 0 ? settings.speechVolume : 1.0
  );

  useEffect(() => {
    if (isPlaying) {
      setManualControlsExpanded(false);
    }
  }, [isPlaying]);

  useEffect(() => {
    if (settings.speechVolume && settings.speechVolume > 0) {
      lastNonZeroVolumeRef.current = settings.speechVolume;
    }
  }, [settings.speechVolume]);

  const handleWordHover = useCallback((wordIdx: number, paragraphIdx?: number) => {
    setHoveredWordIndex((prev) => (prev === wordIdx ? prev : wordIdx));
    if (paragraphIdx !== undefined) {
      setHoveredParagraphIndex((prev) => (prev === paragraphIdx ? prev : paragraphIdx));
    }
  }, []);

  useEffect(() => {
    setHoveredWordIndex(null);
    setHoveredParagraphIndex(null);
  }, [currentIndex, isPlaying]);

  // Document-level natural paragraph structure & chunk index loaded from handle
  const [docParagraphs, setDocParagraphs] = useState<ParagraphIndexEntry[] | null>(null);
  const [docStructure, setDocStructure] = useState<DocumentStructure | null>(null);
  const [locationIndex, setLocationIndex] = useState<DocumentLocationIndex | null>(null);

  // Bounded cache of chunks fetched on-demand during manual scrolling (independent of playback position)
  const scrollChunkCacheRef = useRef<Map<number, HighlightedWordParts[]>>(new Map());
  const inFlightChunksRef = useRef<Set<number>>(new Set());
  const chunkCacheEpochRef = useRef<number>(0);
  const isMountedRef = useRef<boolean>(true);
  const [scrollChunkVersion, setScrollChunkVersion] = useState<number>(0);

  // Scroll-driven virtualization state & measured paragraph heights
  const [scrollTop, setScrollTop] = useState<number>(0);
  const scrollTopRef = useRef<number>(0);
  const [viewportSize, setViewportSize] = useState<{ width: number; height: number }>({
    width: 768,
    height: 600,
  });
  const viewportSizeRef = useRef<{ width: number; height: number }>({
    width: 768,
    height: 600,
  });
  const measuredHeightsRef = useRef<Map<number, number>>(new Map());
  const [measuredHeightVersion, setMeasuredHeightVersion] = useState<number>(0);
  const heightFlushRafRef = useRef<number | null>(null);
  const pendingScrollTopFlushRef = useRef<number | null>(null);
  const isProgrammaticScrollRef = useRef<boolean>(false);
  const programmaticScrollTimerRef = useRef<number | null>(null);
  const hasUserScrolledRef = useRef<boolean>(false);
  const pendingScrollTargetRef = useRef<{
    groupIdx: number;
    paragraphIndex: number;
    smooth: boolean;
    mode: RevealScrollMode;
    preferWord: boolean;
  } | null>(null);
  const lastCenteredParagraphRef = useRef<number>(-1);
  const lastParagraphCountRef = useRef<number>(0);
  const prevCurrentIndexRef = useRef<number>(currentIndex);
  const wasPlayingRef = useRef<boolean>(isPlaying);
  const wasFocusBlurRef = useRef<boolean>(Boolean(settings.focusParagraphBlur));

  const markProgrammaticScroll = useCallback((durationMs = 80) => {
    isProgrammaticScrollRef.current = true;
    if (programmaticScrollTimerRef.current !== null) {
      window.clearTimeout(programmaticScrollTimerRef.current);
    }
    programmaticScrollTimerRef.current = window.setTimeout(() => {
      isProgrammaticScrollRef.current = false;
      programmaticScrollTimerRef.current = null;
    }, durationMs);
  }, []);

  useEffect(() => {
    isMountedRef.current = true;
    return () => {
      isMountedRef.current = false;
      if (programmaticScrollTimerRef.current !== null) {
        window.clearTimeout(programmaticScrollTimerRef.current);
        programmaticScrollTimerRef.current = null;
      }
      if (heightFlushRafRef.current !== null) {
        window.cancelAnimationFrame(heightFlushRafRef.current);
        heightFlushRafRef.current = null;
      }
      pendingScrollTopFlushRef.current = null;
    };
  }, []);

  useEffect(() => {
    let isCancelled = false;
    chunkCacheEpochRef.current += 1;
    scrollChunkCacheRef.current.clear();
    inFlightChunksRef.current.clear();
    setScrollChunkVersion((v) => v + 1);
    measuredHeightsRef.current.clear();
    setMeasuredHeightVersion((v) => v + 1);
    lastCenteredParagraphRef.current = -1;
    lastParagraphCountRef.current = 0;
    hasUserScrolledRef.current = false;
    pendingScrollTargetRef.current = null;
    scrollTopRef.current = 0;
    setScrollTop(0);

    if (!handle) {
      setDocParagraphs(null);
      setDocStructure(null);
      setLocationIndex(null);
      return;
    }

    // Pre-process document structure to detect natural double-newline breaks & outline chapters
    handle
      .getStructure()
      .then((structure) => {
        if (!isCancelled && structure) {
          setDocStructure(structure);
          if (structure?.paragraphs && structure.paragraphs.length > 0) {
            setDocParagraphs(structure.paragraphs);
          } else {
            setDocParagraphs(null);
          }
        }
      })
      .catch((err) => {
        console.warn('[FlowReader] Failed to load document structure:', err);
      });

    if (handle.getLocationIndex) {
      handle
        .getLocationIndex()
        .then((locIdx) => {
          if (!isCancelled) {
            setLocationIndex(locIdx || null);
          }
        })
        .catch((err) => {
          console.warn('[FlowReader] Failed to load document location index:', err);
        });
    } else {
      setLocationIndex(null);
    }

    return () => {
      isCancelled = true;
    };
  }, [handle]);

  // Reset scroll chunk cache when highlight style changes so scrolled chunks re-render with updated styling
  useEffect(() => {
    chunkCacheEpochRef.current += 1;
    scrollChunkCacheRef.current.clear();
    inFlightChunksRef.current.clear();
    setScrollChunkVersion((v) => v + 1);
  }, [settings.highlightStyle]);

  // Track scroll container dimensions for accurate paragraph height estimation & viewport calculations
  useLayoutEffect(() => {
    const el = containerRef.current;
    if (!el) return;

    const updateSize = () => {
      const nextWidth = Math.max(240, el.clientWidth || 768);
      const nextHeight = Math.max(200, el.clientHeight || 600);
      viewportSizeRef.current = { width: nextWidth, height: nextHeight };
      setViewportSize((prev) =>
        Math.abs(prev.width - nextWidth) < 2 && Math.abs(prev.height - nextHeight) < 2
          ? prev
          : { width: nextWidth, height: nextHeight }
      );
    };

    updateSize();

    if (typeof ResizeObserver !== 'undefined') {
      const observer = new ResizeObserver(updateSize);
      observer.observe(el);
      return () => observer.disconnect();
    }

    window.addEventListener('resize', updateSize);
    return () => window.removeEventListener('resize', updateSize);
  }, []);

  // Invalidate measured paragraph heights whenever typography or container width changes
  useEffect(() => {
    measuredHeightsRef.current.clear();
    setMeasuredHeightVersion((v) => v + 1);
  }, [
    settings.flowFontSize,
    settings.lineHeight,
    settings.letterSpacing,
    settings.letterSpacingPreset,
    settings.fontFamily,
    viewportSize.width,
  ]);

  const isPlayingRef = useRef(isPlaying);
  const currentIndexRef = useRef(currentIndex);
  const settingsRef = useRef(settings);
  const wordsRef = useRef(words);
  const effectiveTotalWordsRef = useRef(effectiveTotalWords);
  const getWordsSliceRef = useRef(getWordsSlice);
  const onTogglePlayRef = useRef(onTogglePlay);
  const onIndexChangeRef = useRef(onIndexChange);
  const warmupStatusRef = useRef(warmupStatus);
  const onWordStepRef = useRef(onWordStep);

  useEffect(() => {
    isPlayingRef.current = isPlaying;
    currentIndexRef.current = currentIndex;
    settingsRef.current = settings;
    wordsRef.current = words;
    effectiveTotalWordsRef.current = effectiveTotalWords;
    getWordsSliceRef.current = getWordsSlice;
    onTogglePlayRef.current = onTogglePlay;
    onIndexChangeRef.current = onIndexChange;
    warmupStatusRef.current = warmupStatus;
    onWordStepRef.current = onWordStep;
  }, [isPlaying, currentIndex, settings, words, effectiveTotalWords, getWordsSlice, onTogglePlay, onIndexChange, warmupStatus, onWordStep]);

  // Merge active window words with any on-demand scroll-loaded chunks (deduplicated by global index)
  const loadedWordsByParagraph = useMemo(() => {
    if (!docParagraphs || docParagraphs.length === 0) return null;

    const byParagraph = new Map<number, Array<{ word: HighlightedWordParts; globalIndex: number }>>();
    const wordByGlobalIdx = new Map<number, HighlightedWordParts>();

    // First insert scroll-loaded chunks in ascending chunk order
    const cachedChunkEntries = Array.from(scrollChunkCacheRef.current.entries()).sort(
      (a, b) => a[0] - b[0]
    );
    for (const [, chunkWords] of cachedChunkEntries) {
      for (let i = 0; i < chunkWords.length; i++) {
        const w = chunkWords[i];
        if (!w) continue;
        const gIdx = w.index !== undefined ? w.index : i;
        wordByGlobalIdx.set(gIdx, w);
      }
    }

    // Active window words take precedence (always freshest around playback position)
    for (let i = 0; i < words.length; i++) {
      const w = words[i];
      if (!w) continue;
      const gIdx = w.index !== undefined ? w.index : i;
      wordByGlobalIdx.set(gIdx, w);
    }

    const sortedIndices = Array.from(wordByGlobalIdx.keys()).sort((a, b) => a - b);
    for (let i = 0; i < sortedIndices.length; i++) {
      const globalIdx = sortedIndices[i];
      const w = wordByGlobalIdx.get(globalIdx)!;
      const pIdx = findParagraphIndexForWord(docParagraphs, globalIdx);
      let bucket = byParagraph.get(pIdx);
      if (!bucket) {
        bucket = [];
        byParagraph.set(pIdx, bucket);
      }
      bucket.push({ word: w, globalIndex: globalIdx });
    }

    return byParagraph;
  }, [words, docParagraphs, scrollChunkVersion]);

  // Group words into paragraphs using full-document structure when available, or robust token-level detection
  const paragraphGroups = useMemo<ParagraphGroup[]>(() => {
    if (docParagraphs && docParagraphs.length > 0) {
      return measureDevTiming(
        'FlowReader natural paragraph grouping',
        () =>
          docParagraphs.map((p) => {
            const loaded = loadedWordsByParagraph?.get(p.paragraphIndex) ?? null;
            return {
              paragraphIndex: p.paragraphIndex,
              startWordIndex: p.startWordIndex,
              endWordIndex: p.endWordIndex,
              wordCount: Math.max(1, loaded ? loaded.length : p.wordCount),
              preview: p.preview,
              words: loaded && loaded.length > 0 ? loaded : null,
            };
          }),
        (groups) => ({
          wordCount: effectiveTotalWords,
          paragraphCount: groups.length,
        })
      );
    }

    if (!words || words.length === 0) return [];

    return measureDevTiming(
      'FlowReader natural paragraph grouping',
      () => {
        const finalizeGroup = (
          paragraphIndex: number,
          items: Array<{ word: HighlightedWordParts; globalIndex: number }>
        ): ParagraphGroup => ({
          paragraphIndex,
          startWordIndex: items[0]?.globalIndex ?? 0,
          endWordIndex: items[items.length - 1]?.globalIndex ?? 0,
          wordCount: Math.max(1, items.length),
          words: items,
        });

        const groups: ParagraphGroup[] = [];

        // Strategy B: Token-Level Natural Break Detection (Double Newline vs Sentence End)
        const hasExplicitBreaks = words.some((w) => w?.hasParagraphBreak);

        if (hasExplicitBreaks) {
          let currentPIdx = words[0]?.paragraphIndex ?? 0;
          let currentWords: Array<{ word: HighlightedWordParts; globalIndex: number }> = [];

          for (let idx = 0; idx < words.length; idx++) {
            const w = words[idx];
            if (!w) continue;
            const globalIdx = w.index !== undefined ? w.index : idx;

            currentWords.push({ word: w, globalIndex: globalIdx });

            // ONLY split on natural double newlines, NEVER solely on sentence-ending punctuation
            if (w.hasParagraphBreak && idx < words.length - 1) {
              groups.push(finalizeGroup(currentPIdx, currentWords));
              const nextWord = words[idx + 1];
              currentPIdx =
                nextWord?.paragraphIndex !== undefined && nextWord.paragraphIndex !== currentPIdx
                  ? nextWord.paragraphIndex
                  : currentPIdx + 1;
              currentWords = [];
            }
          }

          if (currentWords.length > 0) {
            groups.push(finalizeGroup(currentPIdx, currentWords));
          }

          return groups;
        }

        // Strategy C: Fallback with Sentence-Punctuation Heuristic Guard
        const distinctIndices = new Set(words.map((w) => w?.paragraphIndex ?? 0)).size;
        const sentenceEndCount = words.filter((w) => w?.hasSentenceEnd).length;
        const isSentenceFragmented =
          distinctIndices > 1 &&
          sentenceEndCount > 0 &&
          Math.abs(distinctIndices - sentenceEndCount) <= 2;

        if (isSentenceFragmented) {
          const TARGET_WORDS_PER_PARAGRAPH = 75;
          let currentWords: Array<{ word: HighlightedWordParts; globalIndex: number }> = [];
          let pCounter = 0;

          for (let idx = 0; idx < words.length; idx++) {
            const w = words[idx];
            if (!w) continue;
            const globalIdx = w.index !== undefined ? w.index : idx;
            currentWords.push({ word: w, globalIndex: globalIdx });

            if (
              w.hasSentenceEnd &&
              currentWords.length >= TARGET_WORDS_PER_PARAGRAPH &&
              idx < words.length - 1
            ) {
              groups.push(finalizeGroup(pCounter, currentWords));
              pCounter++;
              currentWords = [];
            }
          }

          if (currentWords.length > 0) {
            groups.push(finalizeGroup(pCounter, currentWords));
          }

          return groups;
        }

        // Standard contiguous paragraphIndex grouping
        let activePIdx: number | null = null;
        let currentWords: Array<{ word: HighlightedWordParts; globalIndex: number }> = [];
        for (let idx = 0; idx < words.length; idx++) {
          const w = words[idx];
          if (!w) continue;
          const pIdx = w.paragraphIndex ?? 0;
          const globalIdx = w.index !== undefined ? w.index : idx;
          if (activePIdx === null || activePIdx !== pIdx) {
            if (activePIdx !== null && currentWords.length > 0) {
              groups.push(finalizeGroup(activePIdx, currentWords));
            }
            activePIdx = pIdx;
            currentWords = [];
          }
          currentWords.push({ word: w, globalIndex: globalIdx });
        }

        if (activePIdx !== null && currentWords.length > 0) {
          groups.push(finalizeGroup(activePIdx, currentWords));
        }

        return groups;
      },
      (groups) => ({
        wordCount: words.length,
        paragraphCount: groups.length,
      })
    );
  }, [words, docParagraphs, loadedWordsByParagraph, effectiveTotalWords]);

  const paragraphGroupsRef = useRef<ParagraphGroup[]>(paragraphGroups);
  paragraphGroupsRef.current = paragraphGroups;

  // Determine current active paragraph group index from currentIndex
  const activeGroupIdx = useMemo(() => {
    if (paragraphGroups.length === 0) return 0;
    // Fast binary search on [startWordIndex, endWordIndex]
    let low = 0;
    let high = paragraphGroups.length - 1;
    while (low <= high) {
      const mid = (low + high) >> 1;
      const g = paragraphGroups[mid];
      if (currentIndex >= g.startWordIndex && currentIndex <= g.endWordIndex) {
        return mid;
      }
      if (currentIndex < g.startWordIndex) {
        high = mid - 1;
      } else {
        low = mid + 1;
      }
    }
    const clamped = Math.max(0, Math.min(paragraphGroups.length - 1, high));
    return clamped;
  }, [paragraphGroups, currentIndex]);

  const activeGroup = paragraphGroups[activeGroupIdx] || null;
  const activeParagraphIndex = activeGroup?.paragraphIndex ?? 0;

  // Scroll-driven paragraph virtualization layout & visible range
  const layout = useMemo<ParagraphLayoutMetrics>(() => {
    return buildParagraphLayout(
      paragraphGroups,
      measuredHeightsRef.current,
      settings.flowFontSize || 22,
      settings.lineHeight || 1.8,
      viewportSize.width
    );
  }, [
    paragraphGroups,
    measuredHeightVersion,
    settings.flowFontSize,
    settings.lineHeight,
    viewportSize.width,
  ]);

  const visibleRange = useMemo<VisibleParagraphRange>(() => {
    return computeVisibleParagraphRange(layout, scrollTop, viewportSize.height);
  }, [layout, scrollTop, viewportSize.height]);

  const visibleGroups = useMemo(() => {
    return paragraphGroups.slice(visibleRange.startIdx, visibleRange.endIdx);
  }, [paragraphGroups, visibleRange.startIdx, visibleRange.endIdx]);

  const topSpacerHeight = visibleRange.topSpacerHeight;
  const bottomSpacerHeight = visibleRange.bottomSpacerHeight;

  const layoutRef = useRef<ParagraphLayoutMetrics>(layout);
  layoutRef.current = layout;
  const visibleRangeRef = useRef<VisibleParagraphRange>(visibleRange);
  visibleRangeRef.current = visibleRange;

  // On-demand chunk loading for scrolled paragraphs (and proactive warming for small/medium multi-chunk docs)
  useEffect(() => {
    if (!handle || !handle.getProcessedWordsForChunk || !locationIndex) return;
    const chunkRanges = locationIndex.chunks || locationIndex.chunkRanges || [];
    if (chunkRanges.length === 0) return;

    const requestEpoch = chunkCacheEpochRef.current;

    let targetChunks: number[];
    if (chunkRanges.length <= PROACTIVE_LOAD_MAX_CHUNKS) {
      targetChunks = chunkRanges.map((r) => r.chunkIndex);
    } else if (paragraphGroups.length > 0 && visibleRange.endIdx > visibleRange.startIdx) {
      const firstPara = paragraphGroups[visibleRange.startIdx];
      const lastPara = paragraphGroups[Math.min(paragraphGroups.length - 1, visibleRange.endIdx - 1)];
      targetChunks = getChunkIndicesForWordRange(
        chunkRanges,
        firstPara?.startWordIndex ?? 0,
        lastPara?.endWordIndex ?? 0,
        1
      );
    } else {
      targetChunks = [chunkRanges[0].chunkIndex];
    }

    const missingChunks = targetChunks.filter(
      (chunkIdx) =>
        !scrollChunkCacheRef.current.has(chunkIdx) && !inFlightChunksRef.current.has(chunkIdx)
    );

    if (missingChunks.length === 0) return;

    const centerChunk = targetChunks[Math.floor(targetChunks.length / 2)] ?? 0;

    missingChunks.forEach((chunkIdx) => {
      inFlightChunksRef.current.add(chunkIdx);
      handle
        .getProcessedWordsForChunk!(chunkIdx, settings.highlightStyle)
        .then((chunkWords) => {
          inFlightChunksRef.current.delete(chunkIdx);
          if (!isMountedRef.current || requestEpoch !== chunkCacheEpochRef.current) return;

          scrollChunkCacheRef.current.set(chunkIdx, chunkWords);

          // Enforce bounded memory on very large documents while preserving chunks near scroll viewport
          if (scrollChunkCacheRef.current.size > MAX_SCROLL_CACHED_CHUNKS) {
            const evictOrder = Array.from(scrollChunkCacheRef.current.keys()).sort(
              (a, b) => Math.abs(b - centerChunk) - Math.abs(a - centerChunk)
            );
            while (scrollChunkCacheRef.current.size > MAX_SCROLL_CACHED_CHUNKS && evictOrder.length > 0) {
              const evictKey = evictOrder.shift()!;
              if (!targetChunks.includes(evictKey)) {
                scrollChunkCacheRef.current.delete(evictKey);
              }
            }
          }

          setScrollChunkVersion((v) => v + 1);
        })
        .catch((err) => {
          inFlightChunksRef.current.delete(chunkIdx);
          console.warn(`[FlowReader] Failed to load scroll chunk ${chunkIdx}:`, err);
        });
    });
  }, [
    handle,
    locationIndex,
    paragraphGroups,
    visibleRange.startIdx,
    visibleRange.endIdx,
    settings.highlightStyle,
  ]);

  // Measure rendered paragraph heights and apply upward scroll anchoring to prevent jumps.
  // Reads layoutRef (never depends on `layout`) and coalesces React state updates into rAF
  // so measurement can never trigger a synchronous nested useLayoutEffect update loop.
  useLayoutEffect(() => {
    const container = containerRef.current;
    if (!container || visibleRange.endIdx <= visibleRange.startIdx) return;

    const currentLayout = layoutRef.current;
    const samples: MeasuredParagraphSample[] = [];

    for (let idx = visibleRange.startIdx; idx < visibleRange.endIdx; idx++) {
      const group = paragraphGroups[idx];
      if (!group || !group.words || group.words.length === 0) continue;
      const el = groupNodeRefs.current.get(idx) ?? paragraphRefs.current[group.paragraphIndex];
      if (!el) continue;

      const measuredH = el.offsetHeight || Math.round(el.getBoundingClientRect().height);
      if (measuredH <= 0) continue;

      samples.push({
        groupIndex: idx,
        hasWords: true,
        measuredHeight: measuredH,
      });
    }

    if (samples.length === 0) return;

    const { changed, scrollAdjustment } = collectMeasuredParagraphHeightUpdates(
      samples,
      measuredHeightsRef.current,
      currentLayout,
      scrollTopRef.current
    );

    if (!changed) return;

    if (scrollAdjustment !== 0 && !pendingScrollTargetRef.current) {
      markProgrammaticScroll(80);
      const adjustedTop = Math.max(0, container.scrollTop + scrollAdjustment);
      container.scrollTop = adjustedTop;
      scrollTopRef.current = adjustedTop;
      pendingScrollTopFlushRef.current = adjustedTop;
    }

    if (heightFlushRafRef.current === null) {
      heightFlushRafRef.current = window.requestAnimationFrame(() => {
        heightFlushRafRef.current = null;
        if (!isMountedRef.current) return;
        if (pendingScrollTopFlushRef.current !== null) {
          const nextTop = pendingScrollTopFlushRef.current;
          pendingScrollTopFlushRef.current = null;
          setScrollTop(nextTop);
        }
        setMeasuredHeightVersion((v) => v + 1);
      });
    }
  }, [
    visibleRange.startIdx,
    visibleRange.endIdx,
    paragraphGroups,
    scrollChunkVersion,
    settings.flowFontSize,
    settings.lineHeight,
    viewportSize.width,
    markProgrammaticScroll,
  ]);

  const applyContainerScroll = useCallback(
    (container: HTMLDivElement, nextTop: number, smooth: boolean) => {
      const clampedTop = Math.max(0, Math.round(nextTop));
      if (Math.abs(container.scrollTop - clampedTop) <= 1) {
        return;
      }
      markProgrammaticScroll(smooth ? 450 : 80);
      if (smooth && typeof container.scrollTo === 'function') {
        container.scrollTo({ top: clampedTop, behavior: 'smooth' });
      } else {
        container.scrollTop = clampedTop;
        scrollTopRef.current = clampedTop;
        setScrollTop(clampedTop);
      }
    },
    [markProgrammaticScroll]
  );

  // Complete any pending programmatic jump once the target paragraph is mounted (and hydrated) in the DOM
  useLayoutEffect(() => {
    const pending = pendingScrollTargetRef.current;
    const container = containerRef.current;
    if (!pending || !container) return;

    const pEl = paragraphRefs.current[pending.paragraphIndex];
    if (!pEl) return;

    const targetGroup = paragraphGroups[pending.groupIdx];
    const awaitingChunkHydration =
      Boolean(handle?.getProcessedWordsForChunk && locationIndex) &&
      Boolean(targetGroup && (!targetGroup.words || targetGroup.words.length === 0));

    const targetEl =
      pending.preferWord &&
      activeWordRef.current &&
      pEl.contains(activeWordRef.current)
        ? activeWordRef.current
        : pEl;

    const containerRect = container.getBoundingClientRect();
    const targetRect = targetEl.getBoundingClientRect();
    const nextTop = computeRevealScrollTop({
      currentScrollTop: container.scrollTop,
      viewportHeight: container.clientHeight || viewportSizeRef.current.height || 600,
      scrollHeight: container.scrollHeight,
      elementTopInViewport: targetRect.top - containerRect.top,
      elementHeight: targetRect.height,
      mode: pending.mode,
    });

    if (nextTop !== null) {
      applyContainerScroll(container, nextTop, false);
    }

    if (!awaitingChunkHydration) {
      pendingScrollTargetRef.current = null;
    }
  }, [
    visibleRange.startIdx,
    visibleRange.endIdx,
    scrollChunkVersion,
    paragraphGroups,
    handle,
    locationIndex,
    applyContainerScroll,
  ]);

  // Programmatically reveal or scroll to a paragraph/word inside FlowReader's scroll container
  const scrollToGroupIndex = useCallback(
    (
      targetIdx: number,
      options?: {
        smooth?: boolean;
        mode?: RevealScrollMode;
        preferWord?: boolean;
        alignToTop?: boolean;
      }
    ) => {
      const container = containerRef.current;
      const groups = paragraphGroupsRef.current;
      if (!container || groups.length === 0) return;

      const smooth = options?.smooth ?? true;
      const mode: RevealScrollMode = options?.mode ?? 'center';
      const preferWord = options?.preferWord ?? true;
      const alignToTop = options?.alignToTop ?? false;

      if (alignToTop) {
        pendingScrollTargetRef.current = null;
        if (container.scrollTop > 0) {
          applyContainerScroll(container, 0, smooth);
        }
        return;
      }

      const clampedIdx = Math.max(0, Math.min(groups.length - 1, targetIdx));
      const targetGroup = groups[clampedIdx];
      if (!targetGroup) return;

      const pEl = paragraphRefs.current[targetGroup.paragraphIndex];
      if (pEl && targetGroup.words && targetGroup.words.length > 0) {
        pendingScrollTargetRef.current = null;
        const targetEl =
          preferWord &&
          activeWordRef.current &&
          pEl.contains(activeWordRef.current)
            ? activeWordRef.current
            : pEl;

        const containerRect = container.getBoundingClientRect();
        const targetRect = targetEl.getBoundingClientRect();
        const nextTop = computeRevealScrollTop({
          currentScrollTop: container.scrollTop,
          viewportHeight: container.clientHeight || viewportSizeRef.current.height || 600,
          scrollHeight: container.scrollHeight,
          elementTopInViewport: targetRect.top - containerRect.top,
          elementHeight: targetRect.height,
          mode,
        });

        if (nextTop !== null) {
          applyContainerScroll(container, nextTop, smooth);
        }
        return;
      }

      const currentLayout = layoutRef.current;
      const vpHeight = container.clientHeight || viewportSizeRef.current.height || 600;
      const targetTop = computeScrollTopForParagraph(currentLayout, clampedIdx, vpHeight);

      pendingScrollTargetRef.current = {
        groupIdx: clampedIdx,
        paragraphIndex: targetGroup.paragraphIndex,
        smooth,
        mode,
        preferWord,
      };
      markProgrammaticScroll(120);
      container.scrollTop = targetTop;
      scrollTopRef.current = targetTop;
      setScrollTop(targetTop);
    },
    [applyContainerScroll, markProgrammaticScroll]
  );

  // Scroll listener: updates the rendered paragraph window synchronously as the user scrolls
  const handleContainerScroll = useCallback(() => {
    const container = containerRef.current;
    if (!container) return;

    const nextTop = container.scrollTop;
    scrollTopRef.current = nextTop;

    if (!isProgrammaticScrollRef.current) {
      hasUserScrolledRef.current = true;
      pendingScrollTargetRef.current = null;
    }

    const currentLayout = layoutRef.current;
    const prevRange = visibleRangeRef.current;
    const vpHeight = container.clientHeight || viewportSizeRef.current.height || 600;
    const nextRange = computeVisibleParagraphRange(currentLayout, nextTop, vpHeight);

    if (
      nextRange.startIdx !== prevRange.startIdx ||
      nextRange.endIdx !== prevRange.endIdx
    ) {
      setScrollTop(nextTop);
    }
  }, []);

  const handleRestartClick = useCallback(() => {
    hasUserScrolledRef.current = false;
    lastCenteredParagraphRef.current = 0;
    scrollToGroupIndex(0, { smooth: true, alignToTop: true });
    onRestart();
  }, [onRestart, scrollToGroupIndex]);

  // Generate structured chapters/sections for the vertical ChapterScrubber (covers full document)
  const scrubberChapters = useMemo<Chapter[]>(() => {
    if (effectiveTotalWords <= 0 && (!words || words.length === 0)) return [];

    // Strategy 1: Formal outline chapters (e.g. from PDF, EPUB, or Markdown)
    if (docStructure?.chapters && docStructure.chapters.length >= 2) {
      const maxWordIdx = Math.max(0, effectiveTotalWords - 1);
      return docStructure.chapters.map((ch, idx) => {
        const startW = Math.max(0, Math.min(maxWordIdx, ch.startWordIndex));
        const endW = Math.max(startW, Math.min(maxWordIdx, ch.endWordIndex));
        const matchingGroup = paragraphGroups.find(
          (g) => startW >= g.startWordIndex && startW <= g.endWordIndex
        );
        const previewText =
          matchingGroup?.words
            ?.slice(0, 24)
            .map((w) => w.word.original)
            .join(' ') ||
          matchingGroup?.preview ||
          words
            .filter((w) => w && w.index >= startW && w.index < startW + 24)
            .map((w) => w.original)
            .join(' ');

        return {
          id: ch.id || `chap-${idx}`,
          title: ch.title || `Chapter ${idx + 1}`,
          meta: ch.pageStart ? `Page ${ch.pageStart}` : `Chapter ${idx + 1} · ${endW - startW + 1} words`,
          description: previewText,
          startWordIndex: startW,
          endWordIndex: endW,
        };
      });
    }

    // Strategy 2: Natural paragraph blocks across the entire document
    if (paragraphGroups && paragraphGroups.length >= 2) {
      return paragraphGroups.map((group) => {
        const startW = group.startWordIndex;
        const endW = group.endWordIndex;
        const firstWords = group.words
          ? group.words.slice(0, 6).map((w) => w.word.original).join(' ')
          : (group.preview || '').split(/\s+/).slice(0, 6).join(' ');
        const preview = group.words
          ? group.words.slice(0, 24).map((w) => w.word.original).join(' ')
          : (group.preview || '');

        return {
          id: `para-${group.paragraphIndex}`,
          title: firstWords ? `${firstWords}...` : `Paragraph ${group.paragraphIndex + 1}`,
          meta: `Paragraph ${group.paragraphIndex + 1} · ${group.wordCount} words`,
          description: preview,
          startWordIndex: startW,
          endWordIndex: endW,
        };
      });
    }

    // Strategy 3: Paced reading milestones (every ~50-80 words)
    if (!words || words.length === 0) return [];
    const count = Math.min(10, Math.max(3, Math.ceil(words.length / 50)));
    const step = Math.max(1, Math.floor(words.length / count));
    const items: Chapter[] = [];
    for (let i = 0; i < words.length; i += step) {
      const end = Math.min(words.length - 1, i + step - 1);
      const preview = words.slice(i, Math.min(i + 20, words.length)).map((w) => w.original).join(' ');
      const pct = Math.round((i / words.length) * 100);
      items.push({
        id: `section-${i}`,
        title: `Section ${items.length + 1} (${pct}%)`,
        meta: `Word ${i + 1} - ${end + 1}`,
        description: preview,
        startWordIndex: i,
        endWordIndex: end,
      });
    }
    return items;
  }, [words, docStructure, paragraphGroups, effectiveTotalWords]);

  // Current active chapter index in the scrubber
  const currentScrubberIndex = useMemo(() => {
    if (!scrubberChapters || scrubberChapters.length === 0) return 0;
    const foundIdx = scrubberChapters.findIndex(
      (c) => currentIndex >= (c.startWordIndex ?? 0) && currentIndex <= (c.endWordIndex ?? Infinity)
    );
    return foundIdx >= 0 ? foundIdx : 0;
  }, [scrubberChapters, currentIndex]);

  // Handle selecting a chapter from the scrubber
  const handleScrubberSelect = useCallback(
    (chapter: Chapter) => {
      if (chapter.startWordIndex !== undefined) {
        const targetWord = chapter.startWordIndex;
        onIndexChange(targetWord);
        const targetIdx = paragraphGroupsRef.current.findIndex(
          (g) => targetWord >= g.startWordIndex && targetWord <= g.endWordIndex
        );
        if (targetIdx >= 0) {
          lastCenteredParagraphRef.current = paragraphGroupsRef.current[targetIdx].paragraphIndex;
          scrollToGroupIndex(targetIdx, {
            smooth: true,
            mode: 'center',
            preferWord: false,
            alignToTop: targetIdx === 0 && targetWord === 0,
          });
        }
      }
    },
    [onIndexChange, scrollToGroupIndex]
  );

  const activeWord =
    words.find((w) => w && w.index === currentIndex) ||
    (words[currentIndex] &&
    (words[currentIndex].index === undefined || words[currentIndex].index === currentIndex)
      ? words[currentIndex]
      : words[0]);

  const currentWordAnalysis = useMemo(() => {
    if (!settings.smartPace || !activeWord) return null;
    return analyzeWordSmartPace(activeWord);
  }, [settings.smartPace, activeWord]);

  // Keep opening paragraph at top on word 1 entry; reveal mid-document words only when needed,
  // and follow playback / chapter jumps / focus-blur transitions without hiding tall paragraph starts.
  useEffect(() => {
    if (paragraphGroups.length === 0) return;

    const isInitialCenter = lastCenteredParagraphRef.current === -1;
    const paragraphChanged = lastCenteredParagraphRef.current !== activeParagraphIndex;
    const structureHydrated =
      lastParagraphCountRef.current > 0 &&
      lastParagraphCountRef.current !== paragraphGroups.length;
    const resetToStart = currentIndex === 0 && prevCurrentIndexRef.current > 0;
    const startedPlaying = isPlaying && !wasPlayingRef.current;
    const enabledFocusBlur = Boolean(settings.focusParagraphBlur) && !wasFocusBlurRef.current;

    lastParagraphCountRef.current = paragraphGroups.length;
    prevCurrentIndexRef.current = currentIndex;
    wasPlayingRef.current = isPlaying;
    wasFocusBlurRef.current = Boolean(settings.focusParagraphBlur);

    if (isInitialCenter) {
      lastCenteredParagraphRef.current = activeParagraphIndex;
      if (currentIndex === 0) {
        // Opening at word 1 keeps the first paragraph flush at the top (no mid-paragraph centering scroll)
        scrollToGroupIndex(0, { smooth: false, alignToTop: true });
      } else {
        // Entering mid-document reveals the saved word only if it is outside the visible viewport
        scrollToGroupIndex(activeGroupIdx, {
          smooth: false,
          mode: 'if-needed',
          preferWord: true,
        });
      }
    } else if (resetToStart) {
      lastCenteredParagraphRef.current = activeParagraphIndex;
      scrollToGroupIndex(0, { smooth: true, alignToTop: true });
    } else if (paragraphChanged || startedPlaying || enabledFocusBlur) {
      lastCenteredParagraphRef.current = activeParagraphIndex;
      if (activeGroupIdx === 0 && currentIndex === 0) {
        scrollToGroupIndex(0, { smooth: true, alignToTop: true });
      } else {
        scrollToGroupIndex(activeGroupIdx, {
          smooth: true,
          mode: startedPlaying ? 'if-needed' : 'center',
          preferWord: true,
        });
      }
    } else if (structureHydrated && !hasUserScrolledRef.current && currentIndex > 0) {
      // Structure hydrated after initial mount before the user scrolled; reveal saved word only if needed
      scrollToGroupIndex(activeGroupIdx, {
        smooth: false,
        mode: 'if-needed',
        preferWord: true,
      });
    } else if (isPlaying && !hasUserScrolledRef.current && currentIndex > 0) {
      // Keep active word in view while playing down a tall paragraph (e.g., mobile portrait)
      scrollToGroupIndex(activeGroupIdx, {
        smooth: true,
        mode: 'if-needed',
        preferWord: true,
      });
    }
  }, [
    activeParagraphIndex,
    activeGroupIdx,
    currentIndex,
    isPlaying,
    settings.focusParagraphBlur,
    paragraphGroups.length,
    scrollToGroupIndex,
  ]);

  // Playback timer & Speech Narration loop in Flow Mode
  useEffect(() => {
    if (!isPlaying || words.length === 0) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      speechNarrator.stop();
      return;
    }

    if (settings.speechNarration) {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }

      speechNarrator.speakFromIndex({
        words: wordsRef.current,
        startIndex: currentIndexRef.current,
        totalWords: effectiveTotalWordsRef.current,
        getWordsSlice: getWordsSliceRef.current,
        settings: settingsRef.current,
        getCurrentWpm: () => {
          if (warmupStatusRef.current?.isWarmingUp) {
            return warmupStatusRef.current.currentWpm;
          }
          return settingsRef.current.wpm;
        },
        onWordSync: (syncedIdx) => {
          onWordStepRef.current?.();
          onIndexChangeRef.current(syncedIdx);
        },
        onFinished: () => {
          onTogglePlayRef.current();
        },
        isPlayingCheck: () => isPlayingRef.current,
      });

      return () => {
        speechNarrator.stop();
      };
    }

    // Standard auto-tracking timer loop
    const scheduleNextWord = () => {
      if (!isPlayingRef.current) return;

      const currIdx = currentIndexRef.current;
      const totalCount = effectiveTotalWordsRef.current;

      if (currIdx >= totalCount - 1) {
        onTogglePlayRef.current();
        return;
      }

      onWordStepRef.current?.();
      const nextIdx = Math.min(totalCount - 1, currIdx + 1);
      onIndexChangeRef.current(nextIdx);

      const allWords = wordsRef.current;
      const currentWordObj = allWords.find(w => w.index === nextIdx) || (allWords[nextIdx] && (allWords[nextIdx].index === undefined || allWords[nextIdx].index === nextIdx) ? allWords[nextIdx] : undefined);
      
      // Audio metronome tick synchronization
      if (settingsRef.current.metronomeSound && currentWordObj) {
        metronome.playTick(settingsRef.current.metronomeVolume, currentWordObj?.hasSentenceEnd);
      }

      const effectiveWpm = warmupStatusRef.current?.isWarmingUp
        ? warmupStatusRef.current.currentWpm
        : settingsRef.current.wpm;

      const delay = currentWordObj
        ? calculateWordDelayMs(
            currentWordObj,
            effectiveWpm,
            settingsRef.current.smartPunctuationPause,
            settingsRef.current.smartPace
          )
        : (60 / effectiveWpm) * 1000;

      timerRef.current = setTimeout(scheduleNextWord, delay);
    };

    const effectiveWpm = warmupStatusRef.current?.isWarmingUp
      ? warmupStatusRef.current.currentWpm
      : settings.wpm;

    const currentWordObj = words.find(w => w.index === currentIndexRef.current) || (words[currentIndexRef.current] && (words[currentIndexRef.current].index === undefined || words[currentIndexRef.current].index === currentIndexRef.current) ? words[currentIndexRef.current] : words[0]);
    const initialDelay = currentWordObj
      ? calculateWordDelayMs(currentWordObj, effectiveWpm, settings.smartPunctuationPause, settings.smartPace)
      : (60 / effectiveWpm) * 1000;

    timerRef.current = setTimeout(scheduleNextWord, initialDelay);

    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
        timerRef.current = null;
      }
      speechNarrator.stop();
    };
  }, [
    isPlaying,
    settings.speechNarration,
    settings.speechVoiceURI,
    settings.farsiTtsEngine,
    settings.farsiTtsSpeed,
    settings.farsiTtsPitch,
    settings.speechPitch,
    settings.speechVolume,
    settings.speechRateMultiplier,
    settings.wpm,
    settings.smartPunctuationPause,
    settings.smartPace,
    settings.warmupMode,
    words.length > 0,
    effectiveTotalWords
  ]);

  const progressPercent = effectiveTotalWords > 0 ? Math.round(((currentIndex + 1) / effectiveTotalWords) * 100) : 0;
  const wordsRemaining = Math.max(0, effectiveTotalWords - 1 - currentIndex);
  const secondsRemaining = Math.round((wordsRemaining / Math.max(1, settings.wpm)) * 60);
  const remainingMins = Math.floor(secondsRemaining / 60);
  const remainingSecs = secondsRemaining % 60;
  const formattedTimeRemaining = remainingMins > 0 ? `${remainingMins}m ${remainingSecs}s` : `${remainingSecs}s`;

  // The targeted word for the floating marker highlighter pillow:
  // Follows the user's cursor position when hovering, or defaults to current reading word
  const targetWordIndex = hoveredWordIndex !== null ? hoveredWordIndex : currentIndex;

  const isTextRtl = useMemo(() => {
    if (!words || words.length === 0) return false;
    let rtlCount = 0;
    const sample = words.slice(0, 80);
    for (const w of sample) {
      if (w?.isRtl) rtlCount++;
    }
    return rtlCount > 0 && rtlCount >= sample.length * 0.3;
  }, [words]);

  const scrubberRowHeight = useMemo(() => {
    if (!scrubberChapters || scrubberChapters.length === 0) return 10;
    return Math.max(5, Math.min(12, Math.floor(440 / Math.max(1, scrubberChapters.length))));
  }, [scrubberChapters]);

  const controlsState = useMemo(
    () =>
      resolveFlowControlsState({
        isPlaying,
        speechNarration: Boolean(settings.speechNarration),
        manualExpanded: manualControlsExpanded,
      }),
    [isPlaying, settings.speechNarration, manualControlsExpanded]
  );

  const isNarrationMuted = (settings.speechVolume ?? 1.0) <= 0;
  const formattedNarrationRate = `${(settings.speechRateMultiplier || 1.0)
    .toFixed(2)
    .replace(/\.00$/, '.0')
    .replace(/(\.\d)0$/, '$1')}×`;

  const handleToggleNarrationMute = useCallback(() => {
    if ((settings.speechVolume ?? 1.0) <= 0) {
      onUpdateSettings({ speechVolume: lastNonZeroVolumeRef.current || 1.0 });
    } else {
      lastNonZeroVolumeRef.current = settings.speechVolume ?? 1.0;
      onUpdateSettings({ speechVolume: 0 });
    }
  }, [onUpdateSettings, settings.speechVolume]);

  const handleCycleNarrationRate = useCallback(() => {
    const nextRate = getNextNarrationRate(settings.speechRateMultiplier || 1.0);
    onUpdateSettings({ speechRateMultiplier: nextRate });
  }, [onUpdateSettings, settings.speechRateMultiplier]);

  return (
    <div className="flex flex-col flex-1 w-full mx-auto px-4 sm:px-6 py-2 sm:py-3 justify-between h-full min-h-0 relative">
      {/* Top Status & Context Info (Clean unboxed metadata) */}
      <div 
        className={`flex items-center justify-between gap-3 text-xs mb-1.5 transition-opacity duration-700 ease-out shrink-0 z-20 max-w-3xl mx-auto w-full ${
          isIdle ? 'opacity-0' : 'opacity-100'
        }`}
      >
        <div className={`flex items-center gap-2 font-mono tabular-nums ${theme.textMuted}`}>
          <span className={`font-medium ${theme.textPrimary}`}>
            {currentIndex + 1}
            <span className={`font-normal ${theme.textMuted}`}> / {effectiveTotalWords}</span>
          </span>
          <span aria-hidden="true">·</span>
          <span>{formattedTimeRemaining} left</span>
        </div>
      </div>

      {/* Chapter Scrubber Rail (Aligned directly to the middle of the text body) */}
      {scrubberChapters.length > 1 && (
        <aside
          id="flow-chapter-scrubber-rail"
          aria-label="Chapter and reading progress scrubber"
          className={`fixed top-1/2 -translate-y-1/2 z-40 flex items-center justify-center transition-all duration-500 ease-out pointer-events-auto ${
            isIdle ? 'opacity-30 hover:opacity-100' : 'opacity-100'
          }`}
          style={{
            left: isTextRtl ? undefined : `max(8px, calc(50% - 24rem - 58px))`,
            right: isTextRtl ? `max(8px, calc(50% - 24rem - 58px))` : undefined,
          }}
        >
          <ChapterScrubber
            chapters={scrubberChapters}
            currentIndex={currentScrubberIndex}
            onSelect={handleScrubberSelect}
            side={isTextRtl ? 'right' : 'left'}
            dir={isTextRtl ? 'rtl' : 'ltr'}
            disableAutoFlip={true}
            rowHeight={scrubberRowHeight}
            peakLength={48}
            restLength={14}
            radius={4}
            highlightHex={highlight.hex}
            className="py-2"
          />
        </aside>
      )}

      {/* Right Edge Vertical Toolbar */}
      <aside 
        id="flow-right-edge-toolbar"
        aria-label="Flow quick controls"
        className={`fixed right-2 sm:right-3.5 top-1/2 -translate-y-1/2 z-30 flex flex-col items-center gap-2 p-1.5 rounded-2xl border ${theme.borderClass} ${theme.cardBgClass} backdrop-blur-md shadow-2xl transition-opacity duration-500 ease-out max-h-[calc(100vh-80px)] overflow-y-auto select-none ${
          isIdle ? 'opacity-0' : 'opacity-100'
        }`}
      >
        {/* Word Size Controller (Vertical A+ / Size / A-) */}
        <div 
          id="flow-font-size-control-vertical"
          className={`flex flex-col items-center rounded-xl border ${theme.borderClass} ${theme.cardBgClass} p-1 text-xs font-mono shadow-xs w-11`}
          title={`Full text word size: ${settings.flowFontSize || 22}px`}
        >
          <button
            id="flow-font-increase-btn"
            type="button"
            onClick={() => onUpdateSettings({ flowFontSize: Math.min(52, (settings.flowFontSize || 22) + 2) })}
            title="Increase word size (+)"
            aria-label="Increase word size (+)"
            className={`w-full py-1 rounded-lg font-bold text-xs flex items-center justify-center ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors cursor-pointer`}
          >
            <span className="text-[11px] font-bold">A+</span>
          </button>
          <span className={`py-0.5 text-[10px] font-mono font-bold ${theme.textPrimary}`}>
            {settings.flowFontSize || 22}
          </span>
          <button
            id="flow-font-decrease-btn"
            type="button"
            onClick={() => onUpdateSettings({ flowFontSize: Math.max(14, (settings.flowFontSize || 22) - 2) })}
            title="Decrease word size (-)"
            aria-label="Decrease word size (-)"
            className={`w-full py-1 rounded-lg font-bold text-xs flex items-center justify-center ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors cursor-pointer`}
          >
            <span className="text-[11px] font-bold">A-</span>
          </button>
        </div>

        {/* Paragraph Blur Focus Toggle (Vertical) */}
        <button
          id="toggle-paragraph-blur-btn"
          type="button"
          onClick={() => onUpdateSettings({ focusParagraphBlur: !settings.focusParagraphBlur })}
          title={
            settings.focusParagraphBlur
              ? 'Paragraph Focus Blur: ON (Only active or hovered paragraph is unblurred)'
              : 'Paragraph Focus Blur: OFF (Click to focus on one paragraph at a time)'
          }
          aria-label="Toggle Paragraph Blur Focus"
          className={`flex flex-col items-center justify-center p-2 rounded-xl border text-xs transition-all shadow-xs w-11 cursor-pointer ${
            settings.focusParagraphBlur
              ? `font-bold ${highlightTokens.badgeClass}`
              : `${theme.borderClass} ${theme.cardBgClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface}`
          }`}
        >
          <Focus className="w-4 h-4" />
          <span className="text-[8px] font-semibold mt-0.5">Focus</span>
          <span className={`text-[8px] px-1 py-0.2 rounded font-mono font-bold mt-0.5 border ${
            settings.focusParagraphBlur
              ? highlightTokens.badgeClass
              : `${theme.accentSurface} ${theme.borderClass} ${theme.textMuted}`
          }`}>
            {settings.focusParagraphBlur ? 'ON' : 'OFF'}
          </span>
        </button>

        {/* Switch to RSVP View Button (Vertical) */}
        <button
          id="flow-switch-to-rsvp-btn"
          type="button"
          onClick={onSwitchToRsvp}
          title="Switch to Rapid Serial Visual Presentation (RSVP) Mode"
          aria-label="Switch to RSVP Mode"
          className={`flex flex-col items-center justify-center p-2 rounded-xl border ${theme.borderClass} ${theme.cardBgClass} ${theme.textPrimary} hover:${theme.accentSurface} transition-colors shadow-xs w-11 cursor-pointer`}
        >
          <Eye className="w-4 h-4" style={{ color: highlightTokens.textHex }} />
          <span className="text-[8px] font-semibold mt-0.5">RSVP</span>
        </button>
      </aside>

      {/* Main Reading Stage & Text Scroll Container (Item 1 & Item 5: Locked player panel, text itself scrolls on RSVP background) */}
      <div 
        ref={containerRef}
        id="flow-text-container"
        onScroll={handleContainerScroll}
        className={`flex-1 min-h-0 overflow-y-auto no-scrollbar py-4 sm:py-8 select-text leading-relaxed relative ${font.className} ${
          isTextRtl ? 'pr-12 sm:pr-16 pl-4 sm:pl-6' : 'pl-12 sm:pl-16 pr-12 sm:pr-16'
        }`}
        style={{
          fontSize: `${settings.flowFontSize || 22}px`,
          lineHeight: settings.lineHeight || 1.8,
          letterSpacing: `${resolveLetterSpacingEm(settings)}em`,
        }}
      >
        {/* Ambient Glow Focus Halo (Matching RSVP background) */}
        <div 
          className="absolute inset-0 max-w-2xl mx-auto rounded-full blur-3xl pointer-events-none opacity-10 transition-colors"
          style={{ backgroundColor: highlight.hex }}
        />

        {/* Flow Content Rendered by Paragraphs */}
        <LayoutGroup id="flow-reader-marker">
          <div 
            className={`max-w-3xl mx-auto relative z-10 ${
              settings.theme === 'light' || settings.theme === 'sepia'
                ? 'flow-subtle-cursor-light'
                : 'flow-subtle-cursor-dark'
            } ${isTextRtl && settings.fontFamily !== 'vazirmatn' ? 'font-vazirmatn' : ''}`}
            dir={isTextRtl ? 'rtl' : 'ltr'}
          >
            {/* Top Virtualization Spacer */}
            {topSpacerHeight > 0 && (
              <div style={{ height: `${topSpacerHeight}px` }} aria-hidden="true" className="w-full" />
            )}

            {visibleGroups.map((group, localIdx) => {
              const globalGroupIdx = visibleRange.startIdx + localIdx;

              // Determine if this paragraph is unblurred (Focus Paragraph Blur setting)
              const isParagraphUnblurred =
                !settings.focusParagraphBlur ||
                group.paragraphIndex === hoveredParagraphIndex ||
                (hoveredParagraphIndex === null && group.paragraphIndex === activeParagraphIndex);

              const handleParagraphMouseEnter = () =>
                setHoveredParagraphIndex((prev) =>
                  prev === group.paragraphIndex ? prev : group.paragraphIndex
                );

              // Brief hydrating fallback for very large multi-chunk books while chunk loads from storage
              if (!group.words || group.words.length === 0) {
                const placeholderHeight = layout.heights[globalGroupIdx] || 75;
                return (
                  <div
                    key={`para-${group.paragraphIndex}`}
                    data-paragraph-index={group.paragraphIndex}
                    ref={(el) => {
                      paragraphRefs.current[group.paragraphIndex] = el;
                    }}
                    className="flow-root py-2 sm:py-3"
                  >
                    <div
                      dir={isTextRtl ? 'rtl' : 'ltr'}
                      style={{ minHeight: `${Math.max(44, placeholderHeight - 24)}px` }}
                      className={`leading-relaxed transition-opacity duration-200 ${theme.textMuted} opacity-60 ${
                        isTextRtl ? 'font-vazirmatn text-right' : 'text-left'
                      }`}
                    >
                      {group.preview || ''}
                    </div>
                  </div>
                );
              }

              const meta = classifyFlowBlock(group.words, docStructure, settings.highlightStyle);

              // Helper to render individual words with inline markdown formatting & fixation tracking
              const renderWord = (item: FlowWordItem) => {
                const isTarget = item.globalIndex === targetWordIndex;
                const isAudioCurrent = item.globalIndex === currentIndex;
                const isPast = item.globalIndex < currentIndex;
                const isBionic = settings.highlightStyle === 'bionic-prefix';
                const hasWordParts = Boolean(item.word.highlightedText);

                const cleanParts = item.inlineFormatting?.cleanWordParts;
                const cleanDisplay = item.inlineFormatting?.cleanDisplay;

                return (
                  <MarkerHighlight
                    key={`w-${item.globalIndex}`}
                    ref={isAudioCurrent ? activeWordRef : null}
                    highlight={cleanDisplay || item.word.original}
                    wordParts={isBionic && (cleanParts || hasWordParts) ? (cleanParts || item.word) : undefined}
                    markerColor={highlight.hex}
                    isRtl={Boolean(item.word.isRtl)}
                    isActive={isTarget}
                    isHovered={hoveredWordIndex === item.globalIndex}
                    wordIndex={item.globalIndex}
                    paragraphIndex={group.paragraphIndex}
                    onWordSelect={onIndexChange}
                    onWordHover={handleWordHover}
                    inlineCode={item.inlineFormatting?.isInlineCode}
                    isBold={item.inlineFormatting?.isBold}
                    isItalic={item.inlineFormatting?.isItalic}
                    isStrikethrough={item.inlineFormatting?.isStrikethrough}
                    subtleCursor
                    title={`Word #${item.globalIndex + 1}: Click to start reading here`}
                    className={`${
                      isPast && isPlaying
                        ? 'opacity-70 hover:opacity-100'
                        : `${theme.textPrimary} ${
                            theme.isLight ? 'hover:bg-slate-200/70' : 'hover:text-white hover:bg-white/10'
                          }`
                    }`}
                  />
                );
              };

              const isBlockRtl = meta.isRtl !== undefined ? meta.isRtl : isTextRtl;
              const blockDir = meta.direction || (isBlockRtl ? 'rtl' : 'ltr');

              const renderBlockContent = () => {
                // 1. Heading 1
                if (meta.type === 'h1') {
                  return (
                    <div
                      onMouseEnter={handleParagraphMouseEnter}
                      dir={blockDir}
                      className={`mt-6 sm:mt-8 mb-3 sm:mb-4 pt-4 pb-3 border-b ${theme.borderClass} transition-all duration-300 relative ${
                        isParagraphUnblurred
                          ? 'opacity-100 blur-0'
                          : 'opacity-25 blur-[5px] select-none pointer-events-auto'
                      }`}
                    >
                      <div className={`flex items-center gap-2 mb-2 select-none ${isBlockRtl ? 'justify-end' : 'justify-start'}`}>
                        <span 
                          className={`inline-flex items-center gap-1 text-[11px] font-mono font-bold uppercase px-2 py-0.5 rounded-md border tracking-wider shadow-2xs ${highlightTokens.badgeClass}`}
                        >
                          <Hash className="w-3 h-3" />
                          H1
                        </span>
                      </div>
                      <h1 
                        className={`font-black tracking-tight leading-tight flex flex-wrap items-baseline gap-y-1 ${
                          isBlockRtl ? 'font-vazirmatn text-right justify-start' : 'text-left'
                        } ${theme.textPrimary}`}
                        style={{ fontSize: '1.42em' }}
                      >
                        {meta.words.map((item) => {
                          if (item.isPrefixToken) return null;
                          return renderWord(item);
                        })}
                      </h1>
                    </div>
                  );
                }

                // 2. Heading 2
                if (meta.type === 'h2') {
                  return (
                    <div
                      onMouseEnter={handleParagraphMouseEnter}
                      dir={blockDir}
                      className={`mt-5 sm:mt-6 mb-2.5 sm:mb-3 pt-3 pb-2 border-b border-white/5 transition-all duration-300 relative ${
                        isParagraphUnblurred
                          ? 'opacity-100 blur-0'
                          : 'opacity-25 blur-[5px] select-none pointer-events-auto'
                      }`}
                    >
                      <h2 
                        className={`font-extrabold tracking-tight leading-snug flex flex-wrap items-baseline gap-y-1 ${
                          isBlockRtl ? 'font-vazirmatn text-right justify-start' : 'text-left'
                        } ${theme.textPrimary}`}
                        style={{ fontSize: '1.24em' }}
                      >
                        <span 
                          className={`inline-block w-1.5 h-4 rounded-full self-center shrink-0 shadow-2xs select-none ${
                            isBlockRtl ? 'ml-2' : 'mr-2'
                          }`}
                          style={{ backgroundColor: highlight.hex }} 
                        />
                        {meta.words.map((item) => {
                          if (item.isPrefixToken) return null;
                          return renderWord(item);
                        })}
                      </h2>
                    </div>
                  );
                }

                // 3. Heading 3
                if (meta.type === 'h3') {
                  return (
                    <div
                      onMouseEnter={handleParagraphMouseEnter}
                      dir={blockDir}
                      className={`mt-4 sm:mt-5 mb-2 pt-2 transition-all duration-300 relative ${
                        isParagraphUnblurred
                          ? 'opacity-100 blur-0'
                          : 'opacity-25 blur-[5px] select-none pointer-events-auto'
                      }`}
                    >
                      <h3 
                        className={`font-bold tracking-tight leading-snug flex flex-wrap items-baseline gap-y-1 ${
                          isBlockRtl ? 'font-vazirmatn text-right justify-start' : 'text-left'
                        } ${theme.textPrimary}`}
                        style={{ fontSize: '1.14em' }}
                      >
                        {meta.words.map((item) => {
                          if (item.isPrefixToken) return null;
                          return renderWord(item);
                        })}
                      </h3>
                    </div>
                  );
                }

                // 4. Heading 4 / 5 / 6
                if (meta.type === 'h4') {
                  return (
                    <div
                      onMouseEnter={handleParagraphMouseEnter}
                      dir={blockDir}
                      className={`mt-3 sm:mt-4 mb-1.5 pt-1 transition-all duration-300 relative ${
                        isParagraphUnblurred
                          ? 'opacity-100 blur-0'
                          : 'opacity-25 blur-[5px] select-none pointer-events-auto'
                      }`}
                    >
                      <h4 className={`font-semibold uppercase tracking-wider text-xs sm:text-sm text-white/80 flex flex-wrap items-baseline gap-y-1 ${
                        isBlockRtl ? 'font-vazirmatn text-right justify-start' : 'text-left'
                      }`}>
                        {meta.words.map((item) => {
                          if (item.isPrefixToken) return null;
                          return renderWord(item);
                        })}
                      </h4>
                    </div>
                  );
                }

                // 5. Blockquote
                if (meta.type === 'blockquote') {
                  return (
                    <div
                      onMouseEnter={handleParagraphMouseEnter}
                      dir={blockDir}
                      className={`my-3 sm:my-4 transition-all duration-300 relative py-3 px-4 sm:px-6 ${
                        isBlockRtl
                          ? 'rounded-l-2xl rounded-r-none border-r-4 sm:border-r-[5px] border-l-0 text-right'
                          : 'rounded-r-2xl rounded-l-none border-l-4 sm:border-l-[5px] border-r-0 text-left'
                      } ${theme.cardBgClass} bg-opacity-40 backdrop-blur-xs shadow-xs ${
                        isParagraphUnblurred
                          ? 'opacity-100 blur-0'
                          : 'opacity-25 blur-[5px] select-none pointer-events-auto'
                      }`}
                      style={{
                        borderColor: highlight.hex,
                      }}
                    >
                      <div className="flex items-start gap-2.5">
                        <Quote 
                          className={`w-4 h-4 shrink-0 mt-1 opacity-70 ${isBlockRtl ? 'rotate-180' : ''}`}
                          style={{ color: highlight.hex }}
                        />
                        <div className={`flex-1 italic leading-relaxed ${isBlockRtl ? 'font-vazirmatn text-right' : 'text-left'}`}>
                          {meta.words.map((item) => {
                            if (item.isPrefixToken) return null;
                            return renderWord(item);
                          })}
                        </div>
                      </div>
                    </div>
                  );
                }

                // 6. Callouts / Admonitions
                if (meta.type === 'callout') {
                  return (
                    <div
                      onMouseEnter={handleParagraphMouseEnter}
                      dir={blockDir}
                      className={`my-3 sm:my-4 transition-all duration-300 relative rounded-2xl p-4 sm:p-5 border ${
                        meta.calloutType === 'tip'
                          ? 'border-emerald-500/40 bg-emerald-950/20 text-emerald-100'
                          : meta.calloutType === 'warning'
                          ? 'border-amber-500/40 bg-amber-950/20 text-amber-100'
                          : meta.calloutType === 'important'
                          ? 'border-rose-500/40 bg-rose-950/20 text-rose-100'
                          : 'border-blue-500/40 bg-blue-950/20 text-blue-100'
                      } shadow-md ${
                        isParagraphUnblurred
                          ? 'opacity-100 blur-0'
                          : 'opacity-25 blur-[5px] select-none pointer-events-auto'
                      }`}
                    >
                      <div className={`flex items-center gap-2 mb-2.5 font-mono text-xs font-bold tracking-wider uppercase select-none ${
                        isBlockRtl ? 'flex-row-reverse justify-end' : 'flex-row justify-start'
                      }`}>
                        {meta.calloutType === 'tip' && <Sparkles className="w-4 h-4 text-emerald-400" />}
                        {meta.calloutType === 'warning' && <AlertTriangle className="w-4 h-4 text-amber-400" />}
                        {meta.calloutType === 'important' && <Flame className="w-4 h-4 text-rose-400" />}
                        {meta.calloutType === 'note' && <Info className="w-4 h-4 text-blue-400" />}
                        <span>{meta.calloutType}</span>
                      </div>
                      <div className={`leading-relaxed ${isBlockRtl ? 'font-vazirmatn text-right' : 'text-left'}`}>
                        {meta.words.map((item) => {
                          if (item.isPrefixToken) return null;
                          return renderWord(item);
                        })}
                      </div>
                    </div>
                  );
                }

                // 7. Fenced Code Block (Always LTR)
                if (meta.type === 'codeblock') {
                  return (
                    <div
                      onMouseEnter={handleParagraphMouseEnter}
                      dir="ltr"
                      className={`my-3.5 sm:my-5 rounded-2xl border ${theme.borderClass} bg-black/75 dark:bg-black/90 shadow-2xl overflow-hidden font-mono text-[0.88em] text-left transition-all duration-300 relative ${
                        isParagraphUnblurred
                          ? 'opacity-100 blur-0'
                          : 'opacity-25 blur-[5px] select-none pointer-events-auto'
                      }`}
                    >
                      {/* Terminal Header Bar */}
                      <div className="flex items-center justify-between px-3.5 py-2 border-b border-white/10 bg-white/[0.03] select-none" dir="ltr">
                        <div className="flex items-center gap-1.5">
                          <span className="w-2.5 h-2.5 rounded-full bg-red-500/80 inline-block" />
                          <span className="w-2.5 h-2.5 rounded-full bg-yellow-500/80 inline-block" />
                          <span className="w-2.5 h-2.5 rounded-full bg-green-500/80 inline-block" />
                        </div>
                        <span className="inline-flex items-center gap-1 text-[10px] font-mono font-bold uppercase tracking-wider text-zinc-400 bg-white/5 border border-white/10 px-2 py-0.5 rounded-md">
                          <Terminal className="w-3 h-3 text-zinc-400" />
                          {meta.codeLanguage || 'code'}
                        </span>
                      </div>
                      {/* Code Body */}
                      <div className="p-4 overflow-x-auto leading-relaxed text-left font-mono" dir="ltr">
                        {meta.words.map((item) => {
                          if (item.isPrefixToken) return null;
                          return renderWord(item);
                        })}
                      </div>
                    </div>
                  );
                }

                // 8. Unordered Bullet List
                if (meta.type === 'bullet-list') {
                  return (
                    <div
                      onMouseEnter={handleParagraphMouseEnter}
                      dir={blockDir}
                      className={`my-1.5 sm:my-2 flex items-start gap-3 transition-all duration-300 leading-relaxed relative ${
                        isBlockRtl ? 'pr-2 sm:pr-4 pl-0 font-vazirmatn text-right' : 'pl-2 sm:pl-4 pr-0 text-left'
                      } ${
                        isParagraphUnblurred
                          ? 'opacity-100 blur-0'
                          : 'opacity-25 blur-[5px] select-none pointer-events-auto'
                      }`}
                    >
                      <span 
                        className="shrink-0 mt-2.5 w-1.5 h-1.5 rounded-full shadow-xs select-none"
                        style={{ backgroundColor: highlight.hex }} 
                      />
                      <div className={`flex-1 ${isBlockRtl ? 'font-vazirmatn text-right' : 'text-left'}`}>
                        {meta.words.map((item) => {
                          if (item.isPrefixToken) return null;
                          return renderWord(item);
                        })}
                      </div>
                    </div>
                  );
                }

                // 9. Ordered Numbered List
                if (meta.type === 'ordered-list') {
                  return (
                    <div
                      onMouseEnter={handleParagraphMouseEnter}
                      dir={blockDir}
                      className={`my-1.5 sm:my-2 flex items-start gap-2.5 transition-all duration-300 leading-relaxed relative ${
                        isBlockRtl ? 'pr-2 sm:pr-4 pl-0 font-vazirmatn text-right' : 'pl-2 sm:pl-4 pr-0 text-left'
                      } ${
                        isParagraphUnblurred
                          ? 'opacity-100 blur-0'
                          : 'opacity-25 blur-[5px] select-none pointer-events-auto'
                      }`}
                    >
                      <span className={`shrink-0 mt-0.5 px-1.5 py-0.5 rounded-md font-mono text-[11px] font-bold ${theme.cardBgClass} border ${theme.borderClass} text-white/80 select-none shadow-2xs`}>
                        {meta.listMarker || '1.'}
                      </span>
                      <div className={`flex-1 ${isBlockRtl ? 'font-vazirmatn text-right' : 'text-left'}`}>
                        {meta.words.map((item) => {
                          if (item.isPrefixToken) return null;
                          return renderWord(item);
                        })}
                      </div>
                    </div>
                  );
                }

                // 10. Horizontal Rule
                if (meta.type === 'horizontal-rule') {
                  return (
                    <div
                      className={`my-6 sm:my-8 flex items-center justify-center gap-3 relative select-none opacity-60 transition-all duration-300 ${
                        isParagraphUnblurred ? 'opacity-70 blur-0' : 'opacity-20 blur-[2px]'
                      }`}
                    >
                      <div className="flex-1 h-px bg-white/15" />
                      <span className="w-2 h-2 rotate-45 border border-white/30 bg-white/10" />
                      <div className="flex-1 h-px bg-white/15" />
                    </div>
                  );
                }

                // 11. Standard Paragraph (Default)
                return (
                  <div
                    onMouseEnter={handleParagraphMouseEnter}
                    dir={blockDir}
                    className={`py-2 sm:py-3 transition-all duration-300 leading-relaxed relative ${
                      isBlockRtl ? 'font-vazirmatn text-right' : 'text-left'
                    } ${
                      isParagraphUnblurred
                        ? 'opacity-100 blur-0'
                        : 'opacity-25 blur-[5px] select-none pointer-events-auto'
                    }`}
                  >
                    {meta.words.map((item) => renderWord(item))}
                  </div>
                );
              };

              return (
                <div
                  key={`para-${group.paragraphIndex}-${globalGroupIdx}`}
                  data-paragraph-index={group.paragraphIndex}
                  ref={(el) => {
                    paragraphRefs.current[group.paragraphIndex] = el;
                    if (el) {
                      groupNodeRefs.current.set(globalGroupIdx, el);
                    } else {
                      groupNodeRefs.current.delete(globalGroupIdx);
                    }
                  }}
                  className="flow-root"
                >
                  {renderBlockContent()}
                </div>
              );
            })}

            {/* Bottom Virtualization Spacer */}
            {bottomSpacerHeight > 0 && (
              <div style={{ height: `${bottomSpacerHeight}px` }} aria-hidden="true" className="w-full" />
            )}
          </div>
        </LayoutGroup>
      </div>

      {/* Bottom Controls Dock: Compact during manual scrolling; expands for tracking or narration */}
      <div
        id="flow-controls-dock"
        data-controls-mode={controlsState.mode}
        className={`w-full max-w-3xl mx-auto rounded-2xl border ${theme.borderClass} ${theme.cardBgClass} transition-opacity duration-500 ease-out shrink-0 z-20 select-none relative overflow-hidden ${
          controlsState.isExpanded
            ? 'mt-2.5 p-3 sm:p-3.5 shadow-lg flex flex-col gap-2.5'
            : 'mt-2 px-3 py-1.5 shadow-md'
        } ${isIdle ? 'opacity-0' : 'opacity-100'}`}
      >
        {/* Subtle hairline progress indicator in compact manual-reading mode */}
        {!controlsState.isExpanded && (
          <div className="absolute top-0 left-0 right-0 h-[2px] bg-white/5 pointer-events-none" aria-hidden="true">
            <div
              className="h-full w-full transition-transform duration-150 origin-left"
              style={{
                transform: `scaleX(${Math.max(0, Math.min(1, progressPercent / 100))})`,
                backgroundColor: highlight.hex,
                opacity: 0.75,
              }}
            />
          </div>
        )}

        {/* Visual Reading Progress Indicator (Complexity Heatmap — shown during tracking/narration) */}
        {controlsState.showHeatmap && settings.showHeatmapProgress !== false && heatmapData && (
          <div className="pb-1 border-b border-white/5">
            <ReadingHeatmapProgress
              words={words}
              totalWords={effectiveTotalWords}
              currentIndex={currentIndex}
              onIndexChange={onIndexChange}
              heatmapData={heatmapData}
              theme={theme}
              highlightHex={highlight.hex}
              variant="inline"
              onResetHeatmap={onResetHeatmap}
              onOpenStatsModal={onOpenStatsModal}
            />
          </div>
        )}

        <div
          className={`flex items-center justify-between gap-1.5 sm:gap-3 ${
            controlsState.isExpanded ? 'flex-wrap' : 'flex-nowrap'
          }`}
        >
          {/* Left: Restart + quiet progress readout */}
          <div className="flex items-center gap-2 min-w-0">
            <button
              id="flow-restart-btn"
              type="button"
              onClick={handleRestartClick}
              title="Restart from beginning (Shift + R)"
              aria-label="Restart"
              className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border ${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors flex items-center justify-center cursor-pointer`}
            >
              <RotateCcw className="w-4 h-4" />
            </button>
            <span className={`text-xs font-mono tabular-nums ${theme.textMuted} whitespace-nowrap truncate`}>
              {progressPercent}%
              {controlsState.isExpanded && (
                <span className="hidden sm:inline">
                  {controlsState.mode === 'narration'
                    ? ' · Narration'
                    : isPlaying
                    ? ' · Tracking'
                    : ' completed'}
                </span>
              )}
            </span>
          </div>

          {/* Center: Play/Pause (Metallic Shader UI) */}
          <MetallicButton
            id="flow-play-pause-btn"
            viewMode="icon"
            showShortcutHint={false}
            isPlaying={isPlaying}
            onPointerDown={() => {
              if (!isPlaying) {
                onPlayPointerDown?.();
              }
            }}
            onClick={onTogglePlay}
            sheenColor={highlight.hex}
            title={
              isPlaying
                ? settings.speechNarration
                  ? 'Pause Narration (Space)'
                  : 'Pause Tracker (Space)'
                : settings.speechNarration
                ? 'Start Narration (Space)'
                : 'Auto-Track Reading (Space)'
            }
          />

          {/* Right: Activity-specific controls */}
          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {/* Tracking-specific: Rhythmic Metronome Toggle */}
            {controlsState.showMetronome && (
              <button
                id="flow-metronome-toggle-btn"
                type="button"
                onClick={() => onUpdateSettings({ metronomeSound: !settings.metronomeSound })}
                title={
                  settings.metronomeSound
                    ? 'Metronome sound enabled (Click to mute)'
                    : 'Enable rhythmic focus metronome'
                }
                aria-label="Toggle Metronome"
                aria-pressed={Boolean(settings.metronomeSound)}
                className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border transition-colors flex items-center justify-center cursor-pointer ${
                  settings.metronomeSound
                    ? `${getSemanticChipClass('amber', theme.isLight)} font-bold shadow-xs`
                    : `${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface}`
                }`}
              >
                {settings.metronomeSound ? <Volume2 className="w-4 h-4" /> : <VolumeX className="w-4 h-4" />}
              </button>
            )}

            {/* Narration-specific: Voice Volume Mute & Speech Rate Multiplier */}
            {controlsState.showNarrationControls && (
              <>
                <button
                  id="flow-narration-volume-btn"
                  type="button"
                  onClick={handleToggleNarrationMute}
                  title={isNarrationMuted ? 'Unmute narration audio' : 'Mute narration audio'}
                  aria-label={isNarrationMuted ? 'Unmute narration' : 'Mute narration'}
                  aria-pressed={isNarrationMuted}
                  className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border transition-colors flex items-center justify-center cursor-pointer ${
                    isNarrationMuted
                      ? getSemanticChipClass('amber', theme.isLight)
                      : `${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface}`
                  }`}
                >
                  {isNarrationMuted ? <VolumeX className="w-4 h-4" /> : <Volume2 className="w-4 h-4" />}
                </button>
                <button
                  id="flow-narration-rate-btn"
                  type="button"
                  onClick={handleCycleNarrationRate}
                  title={`Narration pace multiplier: ${formattedNarrationRate} (Click to adjust)`}
                  aria-label={`Narration rate ${formattedNarrationRate}`}
                  className={`min-h-[40px] px-2.5 rounded-xl border ${theme.borderClass} ${theme.textPrimary} hover:${theme.accentSurface} font-mono tabular-nums text-xs font-medium whitespace-nowrap transition-colors cursor-pointer`}
                >
                  {formattedNarrationRate}
                </button>
              </>
            )}

            {/* Voice-Over Narration Toggle (always reachable in 1 tap) */}
            <button
              id="flow-voice-toggle-btn"
              type="button"
              onClick={() => onUpdateSettings({ speechNarration: !settings.speechNarration })}
              title={
                settings.speechNarration
                  ? 'Voice-Over Narration is ON (Click to turn off)'
                  : 'Enable Voice-Over Audio Narration'
              }
              aria-label="Toggle Voice-Over Narration"
              aria-pressed={Boolean(settings.speechNarration)}
              className={`min-h-[40px] min-w-[40px] px-2.5 py-2 rounded-xl border transition-colors flex items-center justify-center gap-1.5 cursor-pointer ${
                settings.speechNarration
                  ? `${getSemanticChipClass('red', theme.isLight)} font-semibold shadow-xs ring-1 ring-red-500/30`
                  : `${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface}`
              }`}
            >
              <Headphones className="w-4 h-4 shrink-0" />
              {settings.speechNarration && (
                <span className="hidden sm:inline text-xs whitespace-nowrap">On</span>
              )}
            </button>

            {/* Manual Expand / Collapse Toggle when paused without narration */}
            {controlsState.canToggleCompact && (
              <button
                id="flow-controls-toggle-btn"
                type="button"
                onClick={() => setManualControlsExpanded((prev) => !prev)}
                title={
                  controlsState.isExpanded
                    ? 'Collapse playback controls'
                    : 'Show speed and tracking controls'
                }
                aria-label={
                  controlsState.isExpanded
                    ? 'Collapse playback controls'
                    : 'Show playback controls'
                }
                aria-expanded={controlsState.isExpanded}
                className={`min-h-[40px] min-w-[40px] p-2 rounded-xl border ${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors flex items-center justify-center cursor-pointer`}
              >
                {controlsState.isExpanded ? (
                  <ChevronDown className="w-4 h-4" />
                ) : (
                  <ChevronUp className="w-4 h-4" />
                )}
              </button>
            )}
          </div>
        </div>

        {/* Speed Slider (revealed during tracking, narration, or manual expand) */}
        {controlsState.showSpeedSlider && (
          <div className={`pt-2.5 border-t ${theme.borderClass}`}>
            <SpeedSliderToggle
              wpm={settings.wpm}
              onWpmChange={(wpm) => onUpdateSettings({ wpm })}
              highlightHex={highlight.hex}
              theme={theme}
              warmupStatus={warmupStatus}
              onSkipWarmup={onSkipWarmup}
              isSmartPaceEnabled={settings.smartPace}
              smartPaceAnalysis={currentWordAnalysis}
              onToggleSmartPace={() => onUpdateSettings({ smartPace: !settings.smartPace })}
            />
          </div>
        )}
      </div>
    </div>
  );
};
