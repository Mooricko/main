import test from 'node:test';
import assert from 'node:assert/strict';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import {
  computeMeasuredWpm,
  computeReadingStatsSummary,
  getMeasuredSpeedBadge,
  isQualifyingSession,
} from '../readingStatsSummary';
import { ReadingStatsModal } from '../../components/ReadingStatsModal';
import { DEFAULT_READER_SETTINGS } from '../../store/readerReducer';
import { ReadingSessionRecord } from '../../types';

test('Fresh profile with zero words and zero sessions keeps measured pace null while preserving target speed', () => {
  const summary = computeReadingStatsSummary({
    dwellTimes: new Array(200).fill(0),
    pastSessions: [],
    activeSession: null,
    heatmapBuckets: [],
    targetWpm: 320,
    documentTitle: 'Sample Article',
  });

  assert.equal(summary.totalWordsRead, 0);
  assert.equal(summary.totalSessionsCount, 0);
  assert.equal(summary.totalReadingTimeMs, 0);
  assert.equal(summary.overallAverageWpm, null);
  assert.equal(summary.currentDocAvgWpm, null);
  assert.equal(summary.currentSessionAvgWpm, null);
  assert.equal(summary.targetWpm, 320);
  assert.equal(summary.wpmHistory.length, 0);

  const badge = getMeasuredSpeedBadge(summary.overallAverageWpm, false);
  assert.equal(badge.isMeasured, false);
  assert.ok(!badge.text.includes('Accelerated Flow'));
});

test('Sub-qualifying brief click (under 4 words and under 2.5s) does not fabricate measured WPM or pace tier', () => {
  assert.equal(isQualifyingSession(0, 0), false);
  assert.equal(isQualifyingSession(2, 400), false);
  assert.equal(isQualifyingSession(10, 0), false);
  assert.equal(computeMeasuredWpm(2, 400), null);

  const summary = computeReadingStatsSummary({
    dwellTimes: [150, 150, 0, 0],
    pastSessions: [],
    activeSession: {
      id: 'active_brief',
      startTime: Date.now(),
      wordsRead: 2,
      dwellMs: 300,
      targetWpm: 320,
      documentTitle: 'Sample Article',
      speedPoints: [],
    },
    heatmapBuckets: [],
    targetWpm: 320,
    documentTitle: 'Sample Article',
  });

  assert.equal(summary.overallAverageWpm, null);
  assert.equal(summary.currentDocAvgWpm, null);
  assert.equal(summary.totalSessionsCount, 0);
  assert.equal(summary.wpmHistory.length, 0);
});

test('Completed qualifying session populates measured pace independently from configured target speed', () => {
  assert.equal(isQualifyingSession(25, 6000), true);
  assert.equal(computeMeasuredWpm(25, 6000), 250);

  const completedSession: ReadingSessionRecord = {
    id: 'session_1',
    timestamp: Date.now() - 10000,
    dateLabel: '2026-12-14  02:45 AM',
    documentTitle: 'Deep Focus Guide',
    wordsRead: 25,
    dwellMs: 6000,
    averageWpm: 250,
    targetWpm: 320,
  };

  const summary = computeReadingStatsSummary({
    dwellTimes: new Array(25).fill(240),
    pastSessions: [completedSession],
    activeSession: null,
    heatmapBuckets: [],
    targetWpm: 400, // User raised target later; measured pace must stay 250!
    documentTitle: 'Deep Focus Guide',
  });

  assert.equal(summary.overallAverageWpm, 250);
  assert.equal(summary.targetWpm, 400);
  assert.equal(summary.totalSessionsCount, 1);
  assert.equal(summary.totalWordsRead, 25);
  assert.equal(summary.wpmHistory.length, 1);
  assert.equal(summary.wpmHistory[0].avgWpm, 250);
  assert.equal(summary.wpmHistory[0].targetWpm, 320);

  const badge = getMeasuredSpeedBadge(summary.overallAverageWpm, false);
  assert.equal(badge.isMeasured, true);
  assert.ok(badge.text.includes('Steady Flow'));
});

test('ReadingStatsModal renders empty measured pace + target speed before a session, then measured WPM + pace badge after completion', () => {
  const settings = { ...DEFAULT_READER_SETTINGS, wpm: 320 };

  // 1. Fresh profile (0 words, 0 sessions)
  const freshSummary = computeReadingStatsSummary({
    dwellTimes: [],
    pastSessions: [],
    activeSession: null,
    heatmapBuckets: [],
    targetWpm: settings.wpm,
    documentTitle: 'Sample Article',
  });

  const freshHtml = renderToStaticMarkup(
    React.createElement(ReadingStatsModal, {
      isOpen: true,
      onClose: () => {},
      statsSummary: freshSummary,
      settings,
      currentDocumentTitle: 'Sample Article',
      onClearStats: () => {},
    })
  );

  // Must NOT show "Accelerated Flow" or "320 Avg WPM" on a fresh profile
  assert.ok(!freshHtml.includes('Accelerated Flow'), 'Fresh profile must not display Accelerated Flow badge');
  assert.ok(freshHtml.includes('data-measured="false"'), 'Fresh profile badge must indicate unmeasured state');
  assert.ok(freshHtml.includes('Not measured yet'), 'Fresh profile must display empty measured pace');
  assert.ok(freshHtml.includes('Target speed:'), 'Fresh profile must clearly show configured target speed');
  assert.ok(freshHtml.includes('320 WPM'), 'Fresh profile must display configured target speed value');

  // 2. After completing a qualifying session at 275 measured WPM (with 320 target WPM)
  const completedSummary = computeReadingStatsSummary({
    dwellTimes: [],
    pastSessions: [
      {
        id: 'sess_done',
        timestamp: Date.now() - 5000,
        dateLabel: '2026-12-14  02:46 AM',
        documentTitle: 'Sample Article',
        wordsRead: 55,
        dwellMs: 12000,
        averageWpm: 275,
        targetWpm: 320,
      },
    ],
    activeSession: null,
    heatmapBuckets: [],
    targetWpm: settings.wpm,
    documentTitle: 'Sample Article',
  });

  const completedHtml = renderToStaticMarkup(
    React.createElement(ReadingStatsModal, {
      isOpen: true,
      onClose: () => {},
      statsSummary: completedSummary,
      settings,
      currentDocumentTitle: 'Sample Article',
      onClearStats: () => {},
    })
  );

  assert.ok(completedHtml.includes('data-measured="true"'), 'Completed session badge must indicate measured state');
  assert.ok(completedHtml.includes('Steady Flow'), 'Measured 275 WPM should earn Steady Flow badge');
  assert.ok(completedHtml.includes('>275<'), 'Completed session must populate measured pace metric (275)');
  assert.ok(completedHtml.includes('Avg WPM'), 'Completed session must label measured metric as Avg WPM');
  assert.ok(completedHtml.includes('320 WPM'), 'Target speed must remain visible alongside measured pace');
  assert.ok(!completedHtml.includes('Not measured yet'), 'Empty measured state must clear once a session completes');
});
