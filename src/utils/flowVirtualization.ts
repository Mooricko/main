/**
 * Pure scroll-driven paragraph virtualization helpers for FlowReader.
 *
 * Computes accurate per-paragraph height estimates, prefix-sum offsets,
 * contiguous visible ranges with overscan, centered scroll targets,
 * and overlapping document chunk indices for on-demand loading.
 */

import { LocationChunkRange } from '../types';

export interface VirtualParagraphSizingInput {
  wordCount: number;
}

export interface ParagraphLayoutMetrics {
  heights: number[];
  offsets: number[];
  totalHeight: number;
}

export interface VisibleParagraphRange {
  startIdx: number;
  endIdx: number; // exclusive
  firstVisibleIdx: number;
  lastVisibleIdx: number;
  topSpacerHeight: number;
  bottomSpacerHeight: number;
}

export const DEFAULT_FLOW_OVERSCAN_PX = 700;
export const DEFAULT_MIN_OVERSCAN_PARAGRAPHS = 4;
export const FLOW_INLINE_RENDER_THRESHOLD = 14;

/**
 * Estimates the rendered vertical height (in px) of an unmeasured paragraph
 * from its word count and active typography/container geometry.
 */
export function estimateParagraphHeight(
  wordCount: number,
  fontSizePx: number = 22,
  lineHeight: number = 1.8,
  containerWidthPx: number = 768
): number {
  const safeFontSize = Math.max(12, Math.min(72, fontSizePx || 22));
  const safeLineHeight = Math.max(1.1, Math.min(3.0, lineHeight || 1.8));
  const safeWords = Math.max(1, wordCount || 1);
  // FlowReader content column is max-w-3xl (768px) with horizontal padding
  const effectiveWidth = Math.max(220, Math.min(768, containerWidthPx || 768));
  // Average rendered width per word (word characters + space) is ~3.35x fontSize
  const avgWordWidthPx = safeFontSize * 3.35;
  const wordsPerLine = Math.max(3, Math.floor(effectiveWidth / avgWordWidthPx));
  const estimatedLines = Math.max(1, Math.ceil(safeWords / wordsPerLine));
  // Matches vertical rhythm of flow-root paragraph wrapper (py-2 sm:py-3 -> ~24px)
  const verticalSpacingPx = 28;
  return Math.max(44, Math.round(estimatedLines * safeFontSize * safeLineHeight + verticalSpacingPx));
}

/**
 * Builds per-paragraph heights and prefix-sum top offsets.
 * Uses real measured DOM heights whenever available and falls back to typography-aware estimates.
 */
export function buildParagraphLayout(
  items: ReadonlyArray<VirtualParagraphSizingInput>,
  measuredHeights: ReadonlyMap<number, number>,
  fontSizePx: number,
  lineHeight: number,
  containerWidthPx: number
): ParagraphLayoutMetrics {
  const count = items.length;
  const heights = new Array<number>(count);
  const offsets = new Array<number>(count);
  let cursor = 0;

  for (let i = 0; i < count; i++) {
    offsets[i] = cursor;
    const measured = measuredHeights.get(i);
    const h =
      measured !== undefined && measured > 0
        ? measured
        : estimateParagraphHeight(items[i].wordCount, fontSizePx, lineHeight, containerWidthPx);
    heights[i] = h;
    cursor += h;
  }

  return {
    heights,
    offsets,
    totalHeight: cursor,
  };
}

/**
 * Binary search for the first paragraph whose bottom edge (offset + height) >= targetY.
 */
export function findFirstParagraphAtOrBelow(
  layout: ParagraphLayoutMetrics,
  targetY: number
): number {
  const count = layout.offsets.length;
  if (count === 0) return 0;
  if (targetY <= 0) return 0;
  if (targetY >= layout.totalHeight) return count - 1;

  let low = 0;
  let high = count - 1;
  while (low < high) {
    const mid = (low + high) >> 1;
    const bottom = layout.offsets[mid] + layout.heights[mid];
    if (bottom < targetY) {
      low = mid + 1;
    } else {
      high = mid;
    }
  }
  return low;
}

/**
 * Computes the contiguous slice [startIdx, endIdx) of paragraphs to mount
 * for the current scroll viewport, with both pixel-based and count-based overscan.
 */
export function computeVisibleParagraphRange(
  layout: ParagraphLayoutMetrics,
  scrollTop: number,
  viewportHeight: number,
  options?: {
    overscanPx?: number;
    minOverscanCount?: number;
    inlineThreshold?: number;
  }
): VisibleParagraphRange {
  const count = layout.offsets.length;
  if (count === 0) {
    return {
      startIdx: 0,
      endIdx: 0,
      firstVisibleIdx: 0,
      lastVisibleIdx: 0,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
    };
  }

  const inlineThreshold = options?.inlineThreshold ?? FLOW_INLINE_RENDER_THRESHOLD;
  if (count <= inlineThreshold) {
    return {
      startIdx: 0,
      endIdx: count,
      firstVisibleIdx: 0,
      lastVisibleIdx: count - 1,
      topSpacerHeight: 0,
      bottomSpacerHeight: 0,
    };
  }

  const safeViewportHeight = Math.max(200, viewportHeight || 600);
  const safeScrollTop = Math.max(0, Math.min(scrollTop, Math.max(0, layout.totalHeight - 1)));
  const viewportBottom = safeScrollTop + safeViewportHeight;

  const overscanPx = options?.overscanPx ?? Math.max(DEFAULT_FLOW_OVERSCAN_PX, safeViewportHeight);
  const minOverscanCount = options?.minOverscanCount ?? DEFAULT_MIN_OVERSCAN_PARAGRAPHS;

  const firstVisibleIdx = findFirstParagraphAtOrBelow(layout, safeScrollTop);
  const lastVisibleIdx = findFirstParagraphAtOrBelow(layout, viewportBottom);

  // Expand startIdx backward to satisfy BOTH pixel overscan and minimum paragraph overscan
  const pixelStartIdx = findFirstParagraphAtOrBelow(layout, Math.max(0, safeScrollTop - overscanPx));
  const countStartIdx = Math.max(0, firstVisibleIdx - minOverscanCount);
  const startIdx = Math.min(pixelStartIdx, countStartIdx);

  // Expand endIdx forward (exclusive) to satisfy BOTH pixel overscan and minimum paragraph overscan
  const pixelEndInclusive = findFirstParagraphAtOrBelow(layout, viewportBottom + overscanPx);
  const countEndInclusive = Math.min(count - 1, lastVisibleIdx + minOverscanCount);
  const endIdx = Math.min(count, Math.max(pixelEndInclusive, countEndInclusive) + 1);

  const topSpacerHeight = layout.offsets[startIdx] || 0;
  const renderedEndOffset =
    endIdx > 0 ? layout.offsets[endIdx - 1] + layout.heights[endIdx - 1] : 0;
  const bottomSpacerHeight = Math.max(0, Math.round(layout.totalHeight - renderedEndOffset));

  return {
    startIdx,
    endIdx,
    firstVisibleIdx,
    lastVisibleIdx,
    topSpacerHeight: Math.round(topSpacerHeight),
    bottomSpacerHeight,
  };
}

/**
 * Computes the ideal container scrollTop to center a target paragraph inside viewportHeight.
 */
export function computeScrollTopForParagraph(
  layout: ParagraphLayoutMetrics,
  targetIdx: number,
  viewportHeight: number
): number {
  const count = layout.offsets.length;
  if (count === 0) return 0;
  const clampedIdx = Math.max(0, Math.min(count - 1, targetIdx));
  const safeViewport = Math.max(200, viewportHeight || 600);
  const paraTop = layout.offsets[clampedIdx];
  const paraHeight = layout.heights[clampedIdx];
  const maxScrollTop = Math.max(0, layout.totalHeight - safeViewport);
  const centeredTop = paraTop - Math.max(0, (safeViewport - paraHeight) / 2);
  return Math.max(0, Math.min(maxScrollTop, Math.round(centeredTop)));
}

/**
 * Returns all chunk indices overlapping [startWordIndex, endWordIndex],
 * expanded by `prefetchRadius` adjacent chunks on both sides for gapless scrolling.
 */
export function getChunkIndicesForWordRange(
  chunkRanges: ReadonlyArray<LocationChunkRange>,
  startWordIndex: number,
  endWordIndex: number,
  prefetchRadius: number = 1
): number[] {
  if (!chunkRanges || chunkRanges.length === 0) return [];
  const safeStart = Math.max(0, startWordIndex);
  const safeEnd = Math.max(safeStart, endWordIndex);

  let firstChunk = -1;
  let lastChunk = -1;

  for (let i = 0; i < chunkRanges.length; i++) {
    const r = chunkRanges[i];
    if (r.endWordIndex >= safeStart && r.startWordIndex <= safeEnd) {
      if (firstChunk === -1) firstChunk = i;
      lastChunk = i;
    }
  }

  if (firstChunk === -1) {
    // Fallback to nearest boundary chunk
    const nearest = safeStart > chunkRanges[chunkRanges.length - 1].endWordIndex
      ? chunkRanges.length - 1
      : 0;
    firstChunk = nearest;
    lastChunk = nearest;
  }

  const expandedStart = Math.max(0, firstChunk - Math.max(0, prefetchRadius));
  const expandedEnd = Math.min(chunkRanges.length - 1, lastChunk + Math.max(0, prefetchRadius));

  const indices: number[] = [];
  for (let i = expandedStart; i <= expandedEnd; i++) {
    indices.push(chunkRanges[i].chunkIndex);
  }
  return indices;
}

export type RevealScrollMode = 'if-needed' | 'center' | 'start';

export interface RevealScrollInput {
  /** Current container.scrollTop */
  currentScrollTop: number;
  /** Visible height (container.clientHeight) */
  viewportHeight: number;
  /** Total scrollable height (container.scrollHeight) */
  scrollHeight: number;
  /** Target element top relative to container's visible viewport top (elRect.top - containerRect.top) */
  elementTopInViewport: number;
  /** Target element height (elRect.height) */
  elementHeight: number;
  /** How to reveal the target element inside the scroll container */
  mode: RevealScrollMode;
  /** Preferred breathing room from viewport top/bottom edges in px */
  marginPx?: number;
}

/**
 * Computes the target container scrollTop needed to reveal a word or paragraph
 * inside FlowReader's scroll container without ever hiding the start of tall blocks.
 *
 * Returns `null` when no scroll adjustment is needed (e.g. target is already visible
 * in `'if-needed'` mode, or target scrollTop matches `currentScrollTop`).
 */
export function computeRevealScrollTop(input: RevealScrollInput): number | null {
  const {
    currentScrollTop,
    viewportHeight,
    scrollHeight,
    elementTopInViewport,
    elementHeight,
    mode,
    marginPx = 24,
  } = input;

  if (viewportHeight <= 0 || scrollHeight <= viewportHeight) {
    return currentScrollTop > 0 ? 0 : null;
  }

  const maxScrollTop = Math.max(0, scrollHeight - viewportHeight);
  const safeMargin = Math.min(marginPx, Math.max(8, Math.floor(viewportHeight * 0.12)));
  const visibleEdgeMargin = Math.min(8, safeMargin);
  const elementBottomInViewport = elementTopInViewport + elementHeight;
  const elementTopInContent = currentScrollTop + elementTopInViewport;
  const fitsWithinViewport = elementHeight <= viewportHeight - safeMargin * 2;

  if (mode === 'if-needed') {
    const isAlreadyVisible = fitsWithinViewport
      ? elementTopInViewport >= visibleEdgeMargin &&
        elementBottomInViewport <= viewportHeight - visibleEdgeMargin
      : elementTopInViewport >= 0 && elementTopInViewport <= viewportHeight - safeMargin;

    if (isAlreadyVisible) {
      return null;
    }
  }

  let desiredTop: number;
  if (mode === 'start' || !fitsWithinViewport) {
    // Align top of tall blocks (or start-aligned targets) near the top so opening words never clip above viewport
    desiredTop = elementTopInContent - safeMargin;
  } else {
    desiredTop = elementTopInContent - (viewportHeight - elementHeight) / 2;
  }

  const clampedTop = Math.max(0, Math.min(maxScrollTop, Math.round(desiredTop)));
  if (Math.abs(clampedTop - currentScrollTop) <= 1) {
    return null;
  }
  return clampedTop;
}

export interface MeasuredParagraphSample {
  groupIndex: number;
  hasWords: boolean;
  measuredHeight: number;
}

export interface MeasuredHeightUpdateResult {
  changed: boolean;
  scrollAdjustment: number;
}

export const MEASURED_HEIGHT_MIN_DELTA_PX = 2;

/**
 * Reconciles measured DOM paragraph heights against the cached measurement map.
 *
 * Safeguards against layout-measurement feedback loops:
 * - Ignores unhydrated placeholder rows (whose minHeight derives from `layout.heights`)
 * - Ignores zero/non-finite heights
 * - Applies a 2px deadband so subpixel rounding / zoom jitter never oscillates
 * - Computes upward scroll anchoring adjustment only for paragraphs strictly above `scrollTop`
 */
export function collectMeasuredParagraphHeightUpdates(
  samples: ReadonlyArray<MeasuredParagraphSample>,
  measuredHeights: Map<number, number>,
  layout: ParagraphLayoutMetrics,
  scrollTop: number,
  minDeltaPx: number = MEASURED_HEIGHT_MIN_DELTA_PX
): MeasuredHeightUpdateResult {
  let changed = false;
  let scrollAdjustment = 0;

  for (let i = 0; i < samples.length; i++) {
    const sample = samples[i];
    if (!sample.hasWords) continue;

    const measuredH = Math.round(sample.measuredHeight);
    if (!Number.isFinite(measuredH) || measuredH <= 0) continue;

    const idx = sample.groupIndex;
    const prevRecorded = measuredHeights.get(idx);
    if (prevRecorded !== undefined && Math.abs(prevRecorded - measuredH) < minDeltaPx) {
      continue;
    }

    const prevHeightUsed = layout.heights[idx] ?? measuredH;
    measuredHeights.set(idx, measuredH);
    changed = true;

    // If this paragraph sits strictly above the current viewport, preserve visual scroll position
    if (
      idx < layout.offsets.length &&
      layout.offsets[idx] + prevHeightUsed <= scrollTop + 1
    ) {
      scrollAdjustment += measuredH - prevHeightUsed;
    }
  }

  return { changed, scrollAdjustment };
}


