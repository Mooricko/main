import {
  ReadingHeatmapData,
  ReadingSessionRecord,
  ReadingStatsSummary,
  SessionSpeedProgressPoint,
  WpmHistoryPoint,
} from '../types';
import { getSemanticChipClass, SemanticTone } from './themeStyles';

export const MIN_QUALIFYING_SESSION_WORDS = 4;
export const MIN_QUALIFYING_SESSION_DWELL_MS = 2500;
export const MIN_MEASURED_DWELL_MS = 100;

export interface ActiveSessionSnapshot {
  id: string;
  startTime: number;
  wordsRead: number;
  dwellMs: number;
  targetWpm: number;
  documentTitle: string;
  speedPoints: SessionSpeedProgressPoint[];
}

export interface ComputeReadingStatsSummaryInput {
  dwellTimes: number[];
  pastSessions: ReadingSessionRecord[];
  activeSession: ActiveSessionSnapshot | null;
  savedSpeedTrend?: SessionSpeedProgressPoint[];
  heatmapBuckets: ReadingHeatmapData['buckets'];
  targetWpm: number;
  documentTitle: string;
  isAutoPaused?: boolean;
  nowTimestamp?: number;
}

export interface SpeedBadgeDescriptor {
  text: string;
  isMeasured: boolean;
  tone: SemanticTone;
  className: string;
}

/**
 * Determines whether a reading session has enough measured activity to qualify
 * for computing a real measured pace (WPM) rather than noise or an idle click.
 */
export function isQualifyingSession(wordsRead: number, dwellMs: number): boolean {
  if (!Number.isFinite(wordsRead) || !Number.isFinite(dwellMs)) return false;
  if (wordsRead <= 0 || dwellMs < MIN_MEASURED_DWELL_MS) return false;
  return (
    wordsRead >= MIN_QUALIFYING_SESSION_WORDS ||
    dwellMs >= MIN_QUALIFYING_SESSION_DWELL_MS
  );
}

/**
 * Computes actual measured WPM strictly from measured words and active dwell time.
 * Returns null if the session does not meet the qualifying threshold — never falls
 * back to the configured target WPM.
 */
export function computeMeasuredWpm(wordsRead: number, dwellMs: number): number | null {
  if (!isQualifyingSession(wordsRead, dwellMs)) return null;
  const durationMins = dwellMs / 60000;
  if (durationMins <= 0) return null;
  const raw = Math.round(wordsRead / durationMins);
  if (!Number.isFinite(raw) || raw <= 0) return null;
  return Math.max(10, Math.min(1600, raw));
}

/**
 * Returns the pace tier badge for a measured WPM value, or a neutral unmeasured
 * status badge when no qualifying session has been completed yet.
 */
export function getMeasuredSpeedBadge(
  measuredWpm: number | null | undefined,
  isLight: boolean
): SpeedBadgeDescriptor {
  if (measuredWpm === null || measuredWpm === undefined || !Number.isFinite(measuredWpm) || measuredWpm <= 0) {
    return {
      text: 'No measured pace',
      isMeasured: false,
      tone: 'neutral',
      className: getSemanticChipClass('neutral', isLight),
    };
  }
  if (measuredWpm >= 600) {
    return {
      text: '⚡ Hyper Focus',
      isMeasured: true,
      tone: 'purple',
      className: getSemanticChipClass('purple', isLight),
    };
  }
  if (measuredWpm >= 450) {
    return {
      text: '🚀 Sprint Pace',
      isMeasured: true,
      tone: 'amber',
      className: getSemanticChipClass('amber', isLight),
    };
  }
  if (measuredWpm >= 320) {
    return {
      text: '✨ Accelerated Flow',
      isMeasured: true,
      tone: 'emerald',
      className: getSemanticChipClass('emerald', isLight),
    };
  }
  if (measuredWpm >= 220) {
    return {
      text: '📖 Steady Flow',
      isMeasured: true,
      tone: 'blue',
      className: getSemanticChipClass('blue', isLight),
    };
  }
  return {
    text: '🔍 Deep Analytical',
    isMeasured: true,
    tone: 'neutral',
    className: getSemanticChipClass('neutral', isLight),
  };
}

/**
 * Pure aggregation of reading statistics that strictly separates configured target WPM
 * from measured reading pace. Before any qualifying session exists, measured pace
 * fields remain null while targetWpm reflects the user's configured target speed.
 */
export function computeReadingStatsSummary({
  dwellTimes,
  pastSessions,
  activeSession,
  savedSpeedTrend = [],
  heatmapBuckets,
  targetWpm,
  documentTitle,
  isAutoPaused = false,
  nowTimestamp = Date.now(),
}: ComputeReadingStatsSummaryInput): ReadingStatsSummary {
  // 1. Current document dwell metrics
  let currentDocWordsCount = 0;
  let currentDocDwellTotal = 0;

  if (dwellTimes && dwellTimes.length > 0) {
    for (let i = 0; i < dwellTimes.length; i++) {
      const d = dwellTimes[i] || 0;
      if (d > 40) {
        currentDocWordsCount++;
        currentDocDwellTotal += d;
      }
    }
  }

  const currentDocAvgWpm = computeMeasuredWpm(currentDocWordsCount, currentDocDwellTotal);

  // 2. Aggregate across past completed qualifying sessions
  let pastWordsTotal = 0;
  let pastDwellTotal = 0;
  let weightedWpmSum = 0;

  for (const session of pastSessions) {
    if (session.wordsRead > 0 && session.averageWpm > 0) {
      pastWordsTotal += session.wordsRead;
      pastDwellTotal += session.dwellMs;
      weightedWpmSum += session.averageWpm * session.wordsRead;
    }
  }

  // Include active session only if it has already reached the qualifying threshold
  const activeWords = activeSession ? activeSession.wordsRead : 0;
  const activeDwell = activeSession ? activeSession.dwellMs : 0;
  const activeMeasuredWpm = activeSession
    ? computeMeasuredWpm(activeWords, activeDwell)
    : null;

  let qualifyingActiveWords = 0;
  if (activeSession && activeMeasuredWpm !== null) {
    qualifyingActiveWords = activeWords;
    weightedWpmSum += activeMeasuredWpm * activeWords;
  }

  const totalWordsRead = Math.max(
    pastWordsTotal + activeWords,
    currentDocWordsCount
  );

  const totalReadingTimeMs = Math.max(
    pastDwellTotal + activeDwell,
    currentDocDwellTotal
  );

  const hasQualifyingActive = activeMeasuredWpm !== null;
  const hasQualifyingCurrentDoc = currentDocAvgWpm !== null;

  const totalSessionsCount =
    pastSessions.length +
    (hasQualifyingActive
      ? 1
      : pastSessions.length === 0 && hasQualifyingCurrentDoc
        ? 1
        : 0);

  // Compute weighted overall measured average WPM (null when no qualifying session exists)
  let overallAverageWpm: number | null = null;
  const wordsWithMeasuredWpm = pastWordsTotal + qualifyingActiveWords;
  if (wordsWithMeasuredWpm > 0) {
    overallAverageWpm = Math.round(weightedWpmSum / wordsWithMeasuredWpm);
  } else if (currentDocAvgWpm !== null) {
    overallAverageWpm = currentDocAvgWpm;
  }

  // 3. Construct chronological timeline for WPM over time chart
  const chronologicalSessions = [...pastSessions].reverse();
  const wpmHistory: WpmHistoryPoint[] = chronologicalSessions.map((sess, idx) => ({
    id: sess.id,
    timestamp: sess.timestamp,
    dateLabel: sess.dateLabel,
    timeLabel: new Date(sess.timestamp).toLocaleTimeString(undefined, {
      hour: '2-digit',
      minute: '2-digit',
    }),
    sessionNumber: idx + 1,
    avgWpm: sess.averageWpm,
    targetWpm: sess.targetWpm || targetWpm,
    wordsRead: sess.wordsRead,
    dwellSeconds: Math.round(sess.dwellMs / 1000),
    documentTitle: sess.documentTitle || 'Document',
  }));

  if (activeSession && activeMeasuredWpm !== null) {
    wpmHistory.push({
      id: activeSession.id,
      timestamp: activeSession.startTime,
      dateLabel: 'Now',
      timeLabel: new Date(nowTimestamp).toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
      }),
      sessionNumber: wpmHistory.length + 1,
      avgWpm: activeMeasuredWpm,
      targetWpm: activeSession.targetWpm,
      wordsRead: activeWords,
      dwellSeconds: Math.round(activeDwell / 1000),
      documentTitle: activeSession.documentTitle,
    });
  } else if (wpmHistory.length === 0 && currentDocAvgWpm !== null) {
    wpmHistory.push({
      id: 'current_session_baseline',
      timestamp: nowTimestamp,
      dateLabel: 'Today',
      timeLabel: new Date(nowTimestamp).toLocaleTimeString(undefined, {
        hour: '2-digit',
        minute: '2-digit',
      }),
      sessionNumber: 1,
      avgWpm: currentDocAvgWpm,
      targetWpm,
      wordsRead: currentDocWordsCount,
      dwellSeconds: Math.round(currentDocDwellTotal / 1000),
      documentTitle: documentTitle || 'Current Document',
    });
  }

  // 4. Current session speed trend (keep empty when no real samples exist)
  const currentSessionSpeedTrend: SessionSpeedProgressPoint[] =
    activeSession && activeSession.speedPoints.length > 0
      ? [...activeSession.speedPoints]
      : [...savedSpeedTrend];

  const currentSessionWordsRead = activeSession
    ? activeWords
    : currentSessionSpeedTrend[currentSessionSpeedTrend.length - 1]?.wordsRead ||
      currentDocWordsCount;

  const currentSessionDwellMs = activeSession
    ? activeDwell
    : (currentSessionSpeedTrend[currentSessionSpeedTrend.length - 1]?.second || 0) * 1000 ||
      currentDocDwellTotal;

  const maxTrendWpm = currentSessionSpeedTrend.reduce(
    (max, pt) => Math.max(max, pt.wpm),
    0
  );
  const currentSessionPeakWpm = maxTrendWpm >= 10 ? maxTrendWpm : null;

  const currentSessionAvgWpm: number | null =
    activeMeasuredWpm ??
    (wpmHistory.length > 0 ? wpmHistory[wpmHistory.length - 1].avgWpm : null);

  // 5. Complexity breakdown from heatmap buckets
  let fastWords = 0;
  let steadyWords = 0;
  let complexWords = 0;
  let unreadWords = 0;

  for (const b of heatmapBuckets) {
    const bucketWordCount = Math.max(1, b.endWord - b.startWord + 1);
    if (b.complexityLevel === 'low') fastWords += bucketWordCount;
    else if (b.complexityLevel === 'moderate') steadyWords += bucketWordCount;
    else if (b.complexityLevel === 'high' || b.complexityLevel === 'peak') complexWords += bucketWordCount;
    else unreadWords += bucketWordCount;
  }

  return {
    totalWordsRead,
    totalReadingTimeMs,
    totalSessionsCount,
    overallAverageWpm,
    targetWpm,
    currentDocWordsRead: currentDocWordsCount,
    currentDocDwellMs: currentDocDwellTotal,
    currentDocAvgWpm,
    wpmHistory,
    recentSessions: pastSessions,
    currentSessionSpeedTrend,
    currentSessionWordsRead,
    currentSessionDwellMs,
    currentSessionAvgWpm,
    currentSessionPeakWpm,
    isAutoPaused: Boolean(isAutoPaused),
    complexityBreakdown: {
      fastWords,
      steadyWords,
      complexWords,
      unreadWords,
    },
  };
}
