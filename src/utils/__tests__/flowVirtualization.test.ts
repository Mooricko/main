import test from 'node:test';
import assert from 'node:assert/strict';
import {
  buildParagraphLayout,
  collectMeasuredParagraphHeightUpdates,
  computeRevealScrollTop,
  computeScrollTopForParagraph,
  computeVisibleParagraphRange,
  estimateParagraphHeight,
  findFirstParagraphAtOrBelow,
  FLOW_INLINE_RENDER_THRESHOLD,
  getChunkIndicesForWordRange,
} from '../flowVirtualization';
import { LocationChunkRange } from '../../types';

function make36ParagraphDocument() {
  // 36 paragraphs totaling exactly 1,224 words (34 words average per paragraph, varying lengths)
  const paragraphs: Array<{ wordCount: number; startWordIndex: number; endWordIndex: number }> = [];
  let cursor = 0;
  for (let i = 0; i < 36; i++) {
    // Alternate between shorter headings/paragraphs and longer narrative paragraphs, average = 34
    const wordCount = i % 2 === 0 ? 22 : 46;
    paragraphs.push({
      wordCount,
      startWordIndex: cursor,
      endWordIndex: cursor + wordCount - 1,
    });
    cursor += wordCount;
  }
  assert.equal(cursor, 1224);
  return paragraphs;
}

test('36-paragraph 1,224-word document scrolls from top to last paragraph with zero blank gaps', () => {
  const paragraphs = make36ParagraphDocument();
  const measured = new Map<number, number>();
  const layout = buildParagraphLayout(paragraphs, measured, 22, 1.8, 768);
  const viewportHeight = 640;

  assert.equal(layout.heights.length, 36);
  assert.equal(layout.offsets.length, 36);
  assert.ok(layout.totalHeight > viewportHeight * 3, 'Document should span multiple viewports');

  // Sweep scrollTop from 0 to maxScrollTop in small increments (every 120px)
  const maxScrollTop = Math.max(0, layout.totalHeight - viewportHeight);
  let reachedLastParagraph = false;

  for (let scrollTop = 0; scrollTop <= maxScrollTop + 120; scrollTop += 120) {
    const clampedTop = Math.min(scrollTop, maxScrollTop);
    const range = computeVisibleParagraphRange(layout, clampedTop, viewportHeight);

    assert.ok(range.endIdx > range.startIdx, `Expected mounted paragraphs at scrollTop=${clampedTop}`);

    // Mounted span must completely cover [clampedTop, clampedTop + viewportHeight] with zero blank gaps
    const mountedTop = layout.offsets[range.startIdx];
    const mountedBottom =
      layout.offsets[range.endIdx - 1] + layout.heights[range.endIdx - 1];

    assert.ok(
      mountedTop <= clampedTop,
      `Blank gap at top for scrollTop=${clampedTop}: mountedTop=${mountedTop}`
    );
    assert.ok(
      mountedBottom >= Math.min(layout.totalHeight, clampedTop + viewportHeight),
      `Blank gap at bottom for scrollTop=${clampedTop}: mountedBottom=${mountedBottom}, viewportBottom=${clampedTop + viewportHeight}`
    );

    // Top spacer + mounted heights + bottom spacer must equal totalHeight
    let mountedHeightSum = 0;
    for (let i = range.startIdx; i < range.endIdx; i++) {
      mountedHeightSum += layout.heights[i];
    }
    assert.equal(
      range.topSpacerHeight + mountedHeightSum + range.bottomSpacerHeight,
      layout.totalHeight
    );

    if (range.endIdx === 36) {
      reachedLastParagraph = true;
    }
  }

  assert.equal(reachedLastParagraph, true, 'Scrolling to bottom must mount paragraph 35 (endIdx === 36)');

  // Explicitly verify bottom-most scroll state
  const bottomRange = computeVisibleParagraphRange(layout, maxScrollTop, viewportHeight);
  assert.equal(bottomRange.endIdx, 36);
  assert.equal(bottomRange.lastVisibleIdx, 35);
  assert.equal(bottomRange.bottomSpacerHeight, 0);

  // Scrolling back up to top resets to paragraph 0 with zero top spacer
  const topRange = computeVisibleParagraphRange(layout, 0, viewportHeight);
  assert.equal(topRange.startIdx, 0);
  assert.equal(topRange.firstVisibleIdx, 0);
  assert.equal(topRange.topSpacerHeight, 0);
  assert.ok(topRange.endIdx > 7, 'Initial viewport + overscan renders well past 7 paragraphs');
});

test('small documents under inline threshold render all paragraphs with zero spacers', () => {
  const items = Array.from({ length: FLOW_INLINE_RENDER_THRESHOLD }, () => ({ wordCount: 30 }));
  const layout = buildParagraphLayout(items, new Map(), 22, 1.8, 768);
  const range = computeVisibleParagraphRange(layout, 500, 600);

  assert.equal(range.startIdx, 0);
  assert.equal(range.endIdx, FLOW_INLINE_RENDER_THRESHOLD);
  assert.equal(range.topSpacerHeight, 0);
  assert.equal(range.bottomSpacerHeight, 0);
});

test('measured paragraph heights override estimates and preserve exact offsets', () => {
  const items = [
    { wordCount: 20 },
    { wordCount: 40 },
    { wordCount: 60 },
    { wordCount: 15 },
  ];
  const measured = new Map<number, number>([
    [0, 88],
    [2, 240],
  ]);

  const layout = buildParagraphLayout(items, measured, 22, 1.8, 768);
  assert.equal(layout.heights[0], 88);
  assert.equal(layout.heights[1], estimateParagraphHeight(40, 22, 1.8, 768));
  assert.equal(layout.heights[2], 240);
  assert.equal(layout.heights[3], estimateParagraphHeight(15, 22, 1.8, 768));

  assert.equal(layout.offsets[0], 0);
  assert.equal(layout.offsets[1], 88);
  assert.equal(layout.offsets[2], 88 + layout.heights[1]);
  assert.equal(layout.offsets[3], 88 + layout.heights[1] + 240);
  assert.equal(layout.totalHeight, layout.offsets[3] + layout.heights[3]);

  assert.equal(findFirstParagraphAtOrBelow(layout, 0), 0);
  assert.equal(findFirstParagraphAtOrBelow(layout, 89), 1);
  assert.equal(findFirstParagraphAtOrBelow(layout, layout.offsets[2] + 10), 2);
  assert.equal(findFirstParagraphAtOrBelow(layout, layout.totalHeight + 500), 3);
});

test('computeScrollTopForParagraph centers target paragraph for chapter jumps and resume', () => {
  const paragraphs = make36ParagraphDocument();
  const layout = buildParagraphLayout(paragraphs, new Map(), 22, 1.8, 768);
  const viewportHeight = 600;

  // Paragraph 0 stays at 0
  assert.equal(computeScrollTopForParagraph(layout, 0, viewportHeight), 0);

  // Mid-document jump (paragraph 20) puts paragraph 20 inside the visible range
  const midTargetTop = computeScrollTopForParagraph(layout, 20, viewportHeight);
  const midRange = computeVisibleParagraphRange(layout, midTargetTop, viewportHeight);
  assert.ok(midRange.startIdx <= 20 && 20 < midRange.endIdx);
  assert.ok(layout.offsets[20] >= midTargetTop);
  assert.ok(layout.offsets[20] + layout.heights[20] <= midTargetTop + viewportHeight);

  // Final paragraph jump clamps cleanly to maxScrollTop and mounts paragraph 35
  const endTargetTop = computeScrollTopForParagraph(layout, 35, viewportHeight);
  const endRange = computeVisibleParagraphRange(layout, endTargetTop, viewportHeight);
  assert.equal(endRange.endIdx, 36);
  assert.equal(endRange.bottomSpacerHeight, 0);
});

test('getChunkIndicesForWordRange returns overlapping chunks plus prefetch neighbors', () => {
  // 3-chunk 1,224-word document (500 words/chunk)
  const threeChunks: LocationChunkRange[] = [
    { chunkIndex: 0, startWordIndex: 0, endWordIndex: 499, wordCount: 500 },
    { chunkIndex: 1, startWordIndex: 500, endWordIndex: 999, wordCount: 500 },
    { chunkIndex: 2, startWordIndex: 1000, endWordIndex: 1223, wordCount: 224 },
  ];

  assert.deepEqual(getChunkIndicesForWordRange(threeChunks, 0, 200, 1), [0, 1]);
  assert.deepEqual(getChunkIndicesForWordRange(threeChunks, 450, 550, 1), [0, 1, 2]);
  assert.deepEqual(getChunkIndicesForWordRange(threeChunks, 1100, 1223, 1), [1, 2]);
  assert.deepEqual(getChunkIndicesForWordRange(threeChunks, 1100, 1223, 0), [2]);

  // Large 100-chunk document
  const manyChunks: LocationChunkRange[] = Array.from({ length: 100 }, (_, i) => ({
    chunkIndex: i,
    startWordIndex: i * 500,
    endWordIndex: (i + 1) * 500 - 1,
    wordCount: 500,
  }));

  assert.deepEqual(getChunkIndicesForWordRange(manyChunks, 25100, 25900, 1), [49, 50, 51, 52]);
});

test('computeRevealScrollTop keeps tall opening paragraph at top at 390x844 without hiding word 1', () => {
  // Simulates 390x844 mobile viewport where paragraph 0 wraps taller than container viewport
  const tallParagraphAtTop = {
    currentScrollTop: 0,
    viewportHeight: 460,
    scrollHeight: 2800,
    elementTopInViewport: 16,
    elementHeight: 632,
  };

  // Previously block: 'center' scrolled down ~86px and clipped the opening words above the fold
  assert.equal(computeRevealScrollTop({ ...tallParagraphAtTop, mode: 'if-needed' }), null);
  assert.equal(computeRevealScrollTop({ ...tallParagraphAtTop, mode: 'center' }), null);
  assert.equal(computeRevealScrollTop({ ...tallParagraphAtTop, mode: 'start' }), null);
});

test('computeRevealScrollTop reveals mid-document saved word only when needed', () => {
  // Saved word already comfortably visible near top of viewport -> do NOT scroll
  const visibleWord = computeRevealScrollTop({
    currentScrollTop: 0,
    viewportHeight: 460,
    scrollHeight: 3000,
    elementTopInViewport: 68,
    elementHeight: 32,
    mode: 'if-needed',
  });
  assert.equal(visibleWord, null);

  // Saved word sits below the fold -> center it cleanly in the viewport
  const belowFoldWord = computeRevealScrollTop({
    currentScrollTop: 0,
    viewportHeight: 460,
    scrollHeight: 3000,
    elementTopInViewport: 620,
    elementHeight: 32,
    mode: 'if-needed',
  });
  assert.equal(belowFoldWord, 406);

  // Saved word sits above the current scroll viewport -> scroll back up to reveal it
  const aboveFoldWord = computeRevealScrollTop({
    currentScrollTop: 500,
    viewportHeight: 460,
    scrollHeight: 3000,
    elementTopInViewport: -120,
    elementHeight: 32,
    mode: 'if-needed',
  });
  assert.equal(aboveFoldWord, 166);

  // Saved word near document end clamps to maxScrollTop
  const nearBottomWord = computeRevealScrollTop({
    currentScrollTop: 0,
    viewportHeight: 460,
    scrollHeight: 1000,
    elementTopInViewport: 950,
    elementHeight: 32,
    mode: 'if-needed',
  });
  assert.equal(nearBottomWord, 540);
});

test('collectMeasuredParagraphHeightUpdates skips unhydrated placeholders and prevents 1px jitter loops', () => {
  const paragraphs = Array.from({ length: 10 }, () => ({ wordCount: 30 }));
  const measured = new Map<number, number>();
  const initialLayout = buildParagraphLayout(paragraphs, measured, 22, 1.8, 768);

  // Unhydrated placeholder rows must NEVER be recorded into measured heights
  const placeholderPass = collectMeasuredParagraphHeightUpdates(
    [
      { groupIndex: 0, hasWords: false, measuredHeight: 92 },
      { groupIndex: 1, hasWords: false, measuredHeight: 110 },
    ],
    measured,
    initialLayout,
    0
  );
  assert.equal(placeholderPass.changed, false);
  assert.equal(measured.size, 0);

  // First hydrated measurement updates map and stabilizes on subsequent passes
  const firstPass = collectMeasuredParagraphHeightUpdates(
    [
      { groupIndex: 0, hasWords: true, measuredHeight: 120 },
      { groupIndex: 1, hasWords: true, measuredHeight: 95 },
    ],
    measured,
    initialLayout,
    0
  );
  assert.equal(firstPass.changed, true);
  assert.equal(firstPass.scrollAdjustment, 0);
  assert.equal(measured.get(0), 120);
  assert.equal(measured.get(1), 95);

  const updatedLayout = buildParagraphLayout(paragraphs, measured, 22, 1.8, 768);

  // Subpixel/1px oscillation must not trigger a re-render loop
  const jitterPass = collectMeasuredParagraphHeightUpdates(
    [
      { groupIndex: 0, hasWords: true, measuredHeight: 121 },
      { groupIndex: 1, hasWords: true, measuredHeight: 94 },
    ],
    measured,
    updatedLayout,
    0
  );
  assert.equal(jitterPass.changed, false);
  assert.equal(jitterPass.scrollAdjustment, 0);
  assert.equal(measured.get(0), 120);
  assert.equal(measured.get(1), 95);

  // Paragraph strictly above scrollTop applies exact upward scroll adjustment once
  const aboveViewportLayout = buildParagraphLayout(paragraphs, new Map(), 22, 1.8, 768);
  const measuredAbove = new Map<number, number>();
  const estH0 = aboveViewportLayout.heights[0];
  const scrollAnchorPass = collectMeasuredParagraphHeightUpdates(
    [{ groupIndex: 0, hasWords: true, measuredHeight: estH0 + 40 }],
    measuredAbove,
    aboveViewportLayout,
    estH0 + 200
  );
  assert.equal(scrollAnchorPass.changed, true);
  assert.equal(scrollAnchorPass.scrollAdjustment, 40);
});


