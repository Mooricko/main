import React, { useState, useRef, useMemo } from 'react';
import { 
  X, 
  TrendingUp, 
  BookOpen, 
  Clock, 
  Flame, 
  RotateCcw, 
  Calendar,
  Zap,
  Activity,
  Award,
  ChevronRight,
  Layers,
  Sparkles,
  Pause
} from 'lucide-react';
import { 
  ResponsiveContainer, 
  AreaChart, 
  Area, 
  XAxis, 
  YAxis, 
  Tooltip, 
  CartesianGrid, 
  ReferenceLine 
} from 'recharts';
import { ReaderSettings, ReadingStatsSummary, WpmHistoryPoint } from '../types';
import {
  THEME_CONFIGS,
  HIGHLIGHT_COLORS,
  getHighlightThemeTokens,
  getSemanticChipClass,
} from '../utils/themeStyles';
import { getMeasuredSpeedBadge } from '../utils/readingStatsSummary';
import { ActivityHeatmap, ActivityDatum, formatCompact } from './ActivityHeatmap';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';

interface ReadingStatsModalProps {
  isOpen: boolean;
  onClose: () => void;
  statsSummary: ReadingStatsSummary;
  settings: ReaderSettings;
  currentDocumentTitle: string;
  onClearStats: () => void;
}

export const ReadingStatsModal: React.FC<ReadingStatsModalProps> = ({
  isOpen,
  onClose,
  statsSummary,
  settings,
  currentDocumentTitle,
  onClearStats,
}) => {
  const [filterMode, setFilterMode] = useState<'all' | 'recent' | 'current'>('all');
  const [showConfirmReset, setShowConfirmReset] = useState(false);
  const [heatmapMetric, setHeatmapMetric] = useState<'words' | 'minutes'>('words');
  const [heatmapDays, setHeatmapDays] = useState<number>(365);
  const modalRef = useRef<HTMLDivElement>(null);

  useDialogFocusTrap({
    isOpen,
    containerRef: modalRef,
    onClose,
  });

  const theme = THEME_CONFIGS[settings.theme];
  const highlight = HIGHLIGHT_COLORS[settings.highlightColor];
  const highlightTokens = getHighlightThemeTokens(settings.highlightColor, settings.theme);

  // Aggregate daily reading activity for the ActivityHeatmap
  const activityHeatmapData = useMemo(() => {
    const dailyMap = new Map<string, number>();

    const toDateKey = (ts: number | Date) => {
      const d = new Date(ts);
      if (isNaN(d.getTime())) return null;
      const year = d.getFullYear();
      const month = String(d.getMonth() + 1).padStart(2, '0');
      const day = String(d.getDate()).padStart(2, '0');
      return `${year}-${month}-${day}`;
    };

    // 1. Process recent completed sessions
    if (statsSummary.recentSessions && statsSummary.recentSessions.length > 0) {
      for (const sess of statsSummary.recentSessions) {
        if (!sess.timestamp) continue;
        const key = toDateKey(sess.timestamp);
        if (!key) continue;
        const val = heatmapMetric === 'words' 
          ? sess.wordsRead 
          : Math.max(1, Math.round(sess.dwellMs / 60000));
        dailyMap.set(key, (dailyMap.get(key) || 0) + val);
      }
    }

    // 2. Process chronological history points if any days weren't captured in sessions
    if (statsSummary.wpmHistory && statsSummary.wpmHistory.length > 0) {
      for (const pt of statsSummary.wpmHistory) {
        if (!pt.timestamp) continue;
        const key = toDateKey(pt.timestamp);
        if (!key) continue;
        if (!dailyMap.has(key)) {
          const val = heatmapMetric === 'words'
            ? pt.wordsRead
            : Math.max(1, Math.round((pt.dwellSeconds || 0) / 60));
          dailyMap.set(key, val);
        }
      }
    }

    // 3. Include active document reading today
    if (statsSummary.currentDocWordsRead > 0) {
      const todayKey = toDateKey(new Date());
      if (todayKey) {
        const val = heatmapMetric === 'words'
          ? statsSummary.currentDocWordsRead
          : Math.max(1, Math.round(statsSummary.currentDocDwellMs / 60000));
        dailyMap.set(todayKey, Math.max(dailyMap.get(todayKey) || 0, val));
      }
    }

    const data: ActivityDatum[] = [];
    dailyMap.forEach((value, date) => {
      data.push({ date, value });
    });

    return data;
  }, [statsSummary, heatmapMetric]);

  if (!isOpen) return null;

  // Format milliseconds into human readable mm:ss or hh:mm
  const formatTime = (ms: number): string => {
    const totalSecs = Math.max(0, Math.floor(ms / 1000));
    const mins = Math.floor(totalSecs / 60);
    const secs = totalSecs % 60;
    const hours = Math.floor(mins / 60);

    if (hours > 0) {
      const remMins = mins % 60;
      return `${hours}h ${remMins}m`;
    }
    if (mins > 0) {
      return `${mins}m ${secs}s`;
    }
    return `${secs}s`;
  };

  // Filter WPM history based on selected mode
  let chartData: WpmHistoryPoint[] = statsSummary.wpmHistory;
  if (filterMode === 'recent') {
    chartData = statsSummary.wpmHistory.slice(-10);
  } else if (filterMode === 'current') {
    chartData = statsSummary.wpmHistory.filter(
      (p) => !p.documentTitle || p.documentTitle.toLowerCase() === (currentDocumentTitle || '').toLowerCase()
    );
    if (
      chartData.length === 0 &&
      statsSummary.currentDocWordsRead > 0 &&
      statsSummary.currentDocAvgWpm !== null
    ) {
      chartData = [{
        id: 'curr_doc_live',
        timestamp: Date.now(),
        dateLabel: 'Current',
        timeLabel: 'Active',
        sessionNumber: 1,
        avgWpm: statsSummary.currentDocAvgWpm,
        targetWpm: settings.wpm,
        wordsRead: statsSummary.currentDocWordsRead,
        dwellSeconds: Math.round(statsSummary.currentDocDwellMs / 1000),
        documentTitle: currentDocumentTitle,
      }];
    }
  }

  const measuredAverageWpm =
    typeof statsSummary.overallAverageWpm === 'number' &&
    Number.isFinite(statsSummary.overallAverageWpm) &&
    statsSummary.overallAverageWpm > 0
      ? statsSummary.overallAverageWpm
      : null;
  const hasMeasuredPace = measuredAverageWpm !== null;
  const speedBadge = getMeasuredSpeedBadge(measuredAverageWpm, theme.isLight);

  // Complexity breakdown calculations
  const totalComplexityWords = 
    statsSummary.complexityBreakdown.fastWords +
    statsSummary.complexityBreakdown.steadyWords +
    statsSummary.complexityBreakdown.complexWords;

  const fastPct = totalComplexityWords > 0 
    ? Math.round((statsSummary.complexityBreakdown.fastWords / totalComplexityWords) * 100) 
    : 0;
  const steadyPct = totalComplexityWords > 0 
    ? Math.round((statsSummary.complexityBreakdown.steadyWords / totalComplexityWords) * 100) 
    : 0;
  const complexPct = totalComplexityWords > 0 
    ? Math.max(0, 100 - fastPct - steadyPct) 
    : 0;

  return (
    <div 
      id="reading-stats-modal-backdrop"
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/75 backdrop-blur-xs animate-in fade-in duration-200"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div 
        id="reading-stats-modal"
        ref={modalRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="reading-stats-modal-title"
        tabIndex={-1}
        className={`w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl border ${theme.borderClass} ${theme.cardBgClass} shadow-2xl overflow-hidden animate-modal-slide-fade focus:outline-none`}
      >
        {/* Modal Header */}
        <div className={`flex items-center justify-between px-6 py-4 border-b ${theme.borderClass} shrink-0`}>
          <div className="flex items-center gap-3">
            <div 
              className="p-2.5 rounded-xl border flex items-center justify-center shadow-xs"
              style={{ 
                backgroundColor: `${highlight.hex}15`, 
                borderColor: `${highlight.hex}30`,
                color: highlight.hex 
              }}
            >
              <Activity className="w-5 h-5" />
            </div>
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <h2 id="reading-stats-modal-title" className={`text-base sm:text-lg font-bold tracking-tight ${theme.textPrimary}`}>
                  Reading Statistics & Analytics
                </h2>
                <span
                  id="reading-stats-pace-badge"
                  data-measured={speedBadge.isMeasured ? 'true' : 'false'}
                  className={`px-2 py-0.5 rounded-md text-[11px] font-semibold border ${speedBadge.className}`}
                >
                  {speedBadge.text}
                </span>
              </div>
              <p className={`text-xs ${theme.textMuted}`}>
                Computed from real-time dwell tracking and session history
              </p>
            </div>
          </div>

          <button
            id="close-reading-stats-btn"
            type="button"
            onClick={onClose}
            aria-label="Close reading statistics modal"
            className={`p-2 rounded-xl border ${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Modal Content Body */}
        <div className="flex-1 overflow-y-auto p-5 sm:p-6 space-y-6">
          {/* Top Key Metrics Grid */}
          <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
            {/* 1. Measured Pace (strictly separated from configured target speed) */}
            <div 
              id="stat-card-avg-wpm"
              className={`p-4 rounded-xl border ${theme.borderClass} ${theme.inputBg} relative overflow-hidden flex flex-col justify-between`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`text-xs font-semibold uppercase tracking-wider ${theme.textMuted}`}>
                  Measured Pace
                </span>
                <TrendingUp className={`w-4 h-4 ${theme.isLight ? 'text-emerald-700' : 'text-emerald-400'}`} />
              </div>
              <div>
                <div className="flex items-baseline gap-1.5">
                  {hasMeasuredPace ? (
                    <>
                      <span
                        id="stat-measured-wpm-value"
                        className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${theme.textPrimary}`}
                      >
                        {measuredAverageWpm}
                      </span>
                      <span className={`text-xs font-mono font-medium ${theme.isLight ? 'text-emerald-700' : 'text-emerald-400'}`}>
                        Avg WPM
                      </span>
                    </>
                  ) : (
                    <>
                      <span
                        id="stat-measured-wpm-value"
                        aria-label="No measured pace yet"
                        className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${theme.textMuted}`}
                      >
                        —
                      </span>
                      <span className={`text-xs font-medium ${theme.textMuted}`}>
                        Not measured yet
                      </span>
                    </>
                  )}
                </div>
                <p
                  id="stat-target-wpm-value"
                  className={`text-[11px] ${theme.textMuted} mt-1.5 pt-1.5 border-t ${theme.borderClass} truncate`}
                >
                  Target speed: <span className={`font-mono font-semibold ${theme.textPrimary}`}>{settings.wpm} WPM</span>
                </p>
              </div>
            </div>

            {/* 2. Total Words Read */}
            <div 
              id="stat-card-total-words"
              className={`p-4 rounded-xl border ${theme.borderClass} ${theme.inputBg} relative overflow-hidden flex flex-col justify-between`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`text-xs font-semibold uppercase tracking-wider ${theme.textMuted}`}>
                  Total Words Read
                </span>
                <BookOpen className="w-4 h-4 text-blue-400" />
              </div>
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${theme.textPrimary}`}>
                    {statsSummary.totalWordsRead.toLocaleString()}
                  </span>
                  <span className="text-xs font-mono font-medium text-blue-400">
                    words
                  </span>
                </div>
                <p className={`text-[11px] ${theme.textMuted} mt-1 truncate`}>
                  In doc: {statsSummary.currentDocWordsRead.toLocaleString()} words
                </p>
              </div>
            </div>

            {/* 3. Number of Reading Sessions */}
            <div 
              id="stat-card-sessions-count"
              className={`p-4 rounded-xl border ${theme.borderClass} ${theme.inputBg} relative overflow-hidden flex flex-col justify-between`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`text-xs font-semibold uppercase tracking-wider ${theme.textMuted}`}>
                  Reading Sessions
                </span>
                <Zap className="w-4 h-4 text-amber-400" />
              </div>
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${theme.textPrimary}`}>
                    {statsSummary.totalSessionsCount}
                  </span>
                  <span className="text-xs font-mono font-medium text-amber-400">
                    {statsSummary.totalSessionsCount === 1 ? 'session' : 'sessions'}
                  </span>
                </div>
                <p className={`text-[11px] ${theme.textMuted} mt-1 truncate`}>
                  {statsSummary.recentSessions.length} logged in history
                </p>
              </div>
            </div>

            {/* 4. Total Cognitive Reading Time */}
            <div 
              id="stat-card-total-dwell"
              className={`p-4 rounded-xl border ${theme.borderClass} ${theme.inputBg} relative overflow-hidden flex flex-col justify-between`}
            >
              <div className="flex items-center justify-between mb-2">
                <span className={`text-xs font-semibold uppercase tracking-wider ${theme.textMuted}`}>
                  Total Dwell Time
                </span>
                <Clock className="w-4 h-4 text-purple-400" />
              </div>
              <div>
                <div className="flex items-baseline gap-1.5">
                  <span className={`text-2xl sm:text-3xl font-black font-mono tracking-tight ${theme.textPrimary}`}>
                    {formatTime(statsSummary.totalReadingTimeMs)}
                  </span>
                </div>
                <p className={`text-[11px] ${theme.textMuted} mt-1 truncate`}>
                  Active cognitive reading
                </p>
              </div>
            </div>
          </div>

          {/* Average WPM Over Time Chart Section */}
          <div className={`p-4 sm:p-5 rounded-2xl border ${theme.borderClass} ${theme.inputBg} space-y-4`}>
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <h3 className={`text-sm sm:text-base font-bold ${theme.textPrimary}`}>
                    Average WPM Over Time
                  </h3>
                  <span className={`px-2 py-0.5 rounded text-[10px] font-mono border ${getSemanticChipClass('emerald', theme.isLight)}`}>
                    Measured Speed Trend
                  </span>
                </div>
                <p className={`text-xs ${theme.textMuted}`}>
                  Tracking measured pace against your {settings.wpm} WPM target across reading sessions
                </p>
              </div>

              {/* Filter Pills */}
              <div className={`flex items-center gap-1 p-1 rounded-xl border ${theme.switcherTrackClass} self-start sm:self-auto`}>
                <button
                  type="button"
                  onClick={() => setFilterMode('all')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                    filterMode === 'all'
                      ? `${highlightTokens.badgeClass} border shadow-xs`
                      : `border border-transparent ${theme.textMuted} hover:${theme.textPrimary}`
                  }`}
                >
                  All Sessions ({statsSummary.wpmHistory.length})
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('recent')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                    filterMode === 'recent'
                      ? `${highlightTokens.badgeClass} border shadow-xs`
                      : `border border-transparent ${theme.textMuted} hover:${theme.textPrimary}`
                  }`}
                >
                  Recent 10
                </button>
                <button
                  type="button"
                  onClick={() => setFilterMode('current')}
                  className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all ${
                    filterMode === 'current'
                      ? `${highlightTokens.badgeClass} border shadow-xs`
                      : `border border-transparent ${theme.textMuted} hover:${theme.textPrimary}`
                  }`}
                >
                  This Document
                </button>
              </div>
            </div>

            {/* Recharts Area Chart Container */}
            <div className="w-full h-64 sm:h-72 pt-2">
              {chartData && chartData.length > 0 ? (
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={chartData} margin={{ top: 10, right: 15, left: -20, bottom: 0 }}>
                    <defs>
                      <linearGradient id="wpmGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor={highlight.hex} stopOpacity={0.4} />
                        <stop offset="95%" stopColor={highlight.hex} stopOpacity={0.0} />
                      </linearGradient>
                      <linearGradient id="targetGradient" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.15} />
                        <stop offset="95%" stopColor="#3b82f6" stopOpacity={0.0} />
                      </linearGradient>
                    </defs>

                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(148, 163, 184, 0.1)" vertical={false} />

                    <XAxis 
                      dataKey="dateLabel" 
                      stroke="rgba(148, 163, 184, 0.5)" 
                      fontSize={11} 
                      tickLine={false}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                      tickFormatter={(val, i) => {
                        const pt = chartData[i];
                        return pt ? `${val} #${pt.sessionNumber}` : val;
                      }}
                    />

                    <YAxis 
                      stroke="rgba(148, 163, 184, 0.5)" 
                      fontSize={11} 
                      tickLine={false}
                      axisLine={{ stroke: 'rgba(148, 163, 184, 0.2)' }}
                      unit=" WPM"
                      domain={['dataMin - 40', 'dataMax + 40']}
                    />

                    <Tooltip 
                      content={({ active, payload }) => {
                        if (!active || !payload || !payload.length) return null;
                        const data = payload[0].payload as WpmHistoryPoint;
                        return (
                          <div className={`p-3 rounded-xl border ${theme.borderClass} ${theme.cardBgClass} shadow-xl text-xs space-y-1.5`}>
                            <div className="flex items-center justify-between gap-4 border-b pb-1.5 border-white/10">
                              <span className="font-bold text-white">
                                Session #{data.sessionNumber}
                              </span>
                              <span className="text-slate-400 font-mono">
                                {data.dateLabel} {data.timeLabel}
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-400">Measured Speed:</span>
                              <span className="font-mono font-bold text-emerald-400">
                                {data.avgWpm} WPM
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-400">Configured Target:</span>
                              <span className="font-mono font-medium text-blue-400">
                                {data.targetWpm} WPM
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-400">Words Read:</span>
                              <span className="font-mono text-white">
                                {data.wordsRead} words
                              </span>
                            </div>
                            <div className="flex items-center justify-between gap-4">
                              <span className="text-slate-400">Reading Duration:</span>
                              <span className="font-mono text-white">
                                {data.dwellSeconds}s
                              </span>
                            </div>
                            <div className="pt-1 text-[10px] text-slate-400 truncate max-w-[200px]">
                              Doc: {data.documentTitle}
                            </div>
                          </div>
                        );
                      }}
                    />

                    {/* Reference Line for Target WPM */}
                    <ReferenceLine 
                      y={settings.wpm} 
                      stroke="#ef4444" 
                      strokeDasharray="4 4" 
                      strokeOpacity={0.6}
                      label={{ 
                        value: `Target (${settings.wpm})`, 
                        fill: '#ef4444', 
                        fontSize: 10,
                        position: 'insideTopRight'
                      }} 
                    />

                    <Area
                      type="monotone"
                      dataKey="avgWpm"
                      name="Average WPM"
                      stroke={highlight.hex}
                      strokeWidth={2.5}
                      fillOpacity={1}
                      fill="url(#wpmGradient)"
                      activeDot={{ r: 5, fill: highlight.hex, stroke: '#fff', strokeWidth: 2 }}
                    />
                  </AreaChart>
                </ResponsiveContainer>
              ) : (
                <div className={`h-full flex flex-col items-center justify-center text-center p-6 border border-dashed ${theme.borderClass} rounded-xl`}>
                  <Activity className={`w-8 h-8 ${theme.textMuted} mb-2`} />
                  <p className={`text-sm font-semibold ${theme.textPrimary}`}>
                    No measured reading sessions yet
                  </p>
                  <p className={`text-xs ${theme.textMuted} mt-1 max-w-sm`}>
                    Target speed is set to <span className={`font-mono font-semibold ${theme.textPrimary}`}>{settings.wpm} WPM</span>. Complete a short reading session to measure your actual pace over time.
                  </p>
                </div>
              )}
            </div>
          </div>

          {/* Daily Reading Activity Heatmap & Consistency Section */}
          <div 
            id="stat-card-activity-heatmap" 
            className={`p-4 sm:p-5 rounded-2xl border ${theme.borderClass} ${theme.inputBg} space-y-4`}
          >
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <div className="flex items-center gap-2">
                  <Flame className="w-4 h-4 text-amber-400" />
                  <h3 className={`text-sm sm:text-base font-bold ${theme.textPrimary}`}>
                    Daily Reading Activity & Streaks
                  </h3>
                  <span 
                    className="px-2 py-0.5 rounded text-[10px] font-mono font-semibold border shadow-xs"
                    style={{
                      backgroundColor: `${highlight.hex}15`,
                      borderColor: `${highlight.hex}30`,
                      color: highlight.hex,
                    }}
                  >
                    Habit Heatmap
                  </span>
                </div>
                <p className={`text-xs ${theme.textMuted}`}>
                  Daily reading frequency, streak consistency, and volume across the calendar
                </p>
              </div>

              {/* Metric & Range Selector Controls */}
              <div className="flex items-center gap-2 flex-wrap">
                {/* Metric toggle */}
                <div className="flex items-center gap-1 p-1 rounded-xl bg-black/20 border border-white/5">
                  <button
                    type="button"
                    onClick={() => setHeatmapMetric('words')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      heatmapMetric === 'words'
                        ? `${highlight.bgBadge} border shadow-xs`
                        : `${theme.textMuted} hover:${theme.textPrimary}`
                    }`}
                  >
                    Words Read
                  </button>
                  <button
                    type="button"
                    onClick={() => setHeatmapMetric('minutes')}
                    className={`px-2.5 py-1 rounded-lg text-xs font-semibold transition-all cursor-pointer ${
                      heatmapMetric === 'minutes'
                        ? `${highlight.bgBadge} border shadow-xs`
                        : `${theme.textMuted} hover:${theme.textPrimary}`
                    }`}
                  >
                    Reading Time
                  </button>
                </div>

                {/* Days range toggle */}
                <div className="flex items-center gap-1 p-1 rounded-xl bg-black/20 border border-white/5">
                  {[
                    { label: '90d', days: 90 },
                    { label: '180d', days: 180 },
                    { label: '1 Year', days: 365 },
                  ].map((range) => (
                    <button
                      key={range.days}
                      type="button"
                      onClick={() => setHeatmapDays(range.days)}
                      className={`px-2 py-1 rounded-lg text-[11px] font-semibold transition-all cursor-pointer ${
                        heatmapDays === range.days
                          ? 'bg-white/10 text-white border border-white/15 shadow-xs'
                          : `${theme.textMuted} hover:${theme.textPrimary}`
                      }`}
                    >
                      {range.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            {/* Activity Heatmap Canvas */}
            <div className="w-full pt-1">
              <ActivityHeatmap
                data={activityHeatmapData}
                color={highlight.hex}
                unit={heatmapMetric === 'words' ? 'words' : 'min'}
                days={heatmapDays}
                showLegend={true}
                showMonths={true}
                showWeekdays={true}
                autoPlay={false}
                formatValue={formatCompact}
              />
            </div>
          </div>

          {/* Dwell Complexity Breakdown (from Heatmap Buckets) */}
          <div className={`p-4 sm:p-5 rounded-2xl border ${theme.borderClass} ${theme.inputBg} space-y-3`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Layers className="w-4 h-4 text-amber-400" />
                <h3 className={`text-sm sm:text-base font-bold ${theme.textPrimary}`}>
                  Cognitive Dwell & Complexity Profile
                </h3>
              </div>
              <span className={`text-xs ${theme.textMuted}`}>
                Based on word dwell times & cognitive load
              </span>
            </div>

            {/* Segmented Distribution Bar */}
            <div className="h-3 w-full rounded-full overflow-hidden flex bg-black/40 border border-white/5">
              <div 
                className="h-full bg-emerald-500 transition-all duration-500" 
                style={{ width: `${fastPct}%` }}
                title={`Smooth / Fast: ${fastPct}%`}
              />
              <div 
                className="h-full bg-amber-500 transition-all duration-500" 
                style={{ width: `${steadyPct}%` }}
                title={`Steady Flow: ${steadyPct}%`}
              />
              <div 
                className="h-full bg-rose-500 transition-all duration-500" 
                style={{ width: `${complexPct}%` }}
                title={`Deep Focus / Complex: ${complexPct}%`}
              />
            </div>

            {/* Legend Pills */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 pt-1 text-xs">
              <div className="flex items-center gap-2 p-2 rounded-lg bg-black/20 border border-emerald-500/20">
                <span className="w-2.5 h-2.5 rounded-full bg-emerald-500 shrink-0" />
                <div className="min-w-0">
                  <span className="font-semibold text-emerald-400 block truncate">
                    Smooth Flow ({fastPct}%)
                  </span>
                  <span className={`text-[11px] ${theme.textMuted}`}>
                    {statsSummary.complexityBreakdown.fastWords} words read swiftly
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 p-2 rounded-lg bg-black/20 border border-amber-500/20">
                <span className="w-2.5 h-2.5 rounded-full bg-amber-500 shrink-0" />
                <div className="min-w-0">
                  <span className="font-semibold text-amber-400 block truncate">
                    Steady Pace ({steadyPct}%)
                  </span>
                  <span className={`text-[11px] ${theme.textMuted}`}>
                    {statsSummary.complexityBreakdown.steadyWords} words at normal tempo
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-2 p-2 rounded-lg bg-black/20 border border-rose-500/20">
                <span className="w-2.5 h-2.5 rounded-full bg-rose-500 shrink-0" />
                <div className="min-w-0">
                  <span className="font-semibold text-rose-400 block truncate">
                    Deep Focus ({complexPct}%)
                  </span>
                  <span className={`text-[11px] ${theme.textMuted}`}>
                    {statsSummary.complexityBreakdown.complexWords} words re-read or paused
                  </span>
                </div>
              </div>
            </div>
          </div>

          {/* Recent Reading Sessions History List */}
          <div className={`p-4 sm:p-5 rounded-2xl border ${theme.borderClass} ${theme.inputBg} space-y-3`}>
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Calendar className="w-4 h-4 text-blue-400" />
                <h3 className={`text-sm sm:text-base font-bold ${theme.textPrimary}`}>
                  Reading Sessions History
                </h3>
              </div>
              <span className={`text-xs ${theme.textMuted}`}>
                {statsSummary.recentSessions.length} total recorded
              </span>
            </div>

            {statsSummary.recentSessions.length > 0 ? (
              <div className="space-y-2 max-h-56 overflow-y-auto pr-1">
                {statsSummary.recentSessions.map((session, index) => (
                  <div
                    key={session.id || `session-${index}`}
                    className={`flex flex-col sm:flex-row sm:items-center justify-between p-3 rounded-xl border ${theme.borderClass} bg-black/20 hover:bg-black/30 transition-colors gap-2`}
                  >
                    <div className="flex items-center gap-3 min-w-0">
                      <div className="flex flex-col items-center justify-center w-9 h-9 rounded-lg bg-white/5 border border-white/10 font-mono font-bold text-xs text-white shrink-0">
                        <span>#{statsSummary.recentSessions.length - index}</span>
                      </div>
                      <div className="min-w-0">
                        <h4 className={`text-xs font-semibold ${theme.textPrimary} truncate`}>
                          {session.documentTitle || 'Untitled Reading'}
                        </h4>
                        <p className={`text-[11px] ${theme.textMuted}`}>
                          {session.dateLabel} • {formatTime(session.dwellMs)} duration
                        </p>
                      </div>
                    </div>

                    <div className="flex items-center gap-3 self-end sm:self-auto shrink-0">
                      <div className="text-right">
                        <span className={`text-xs font-mono font-bold ${theme.textPrimary} block`}>
                          {session.wordsRead} words
                        </span>
                        <span className="text-[10px] text-slate-400">
                          Target: {session.targetWpm} WPM
                        </span>
                      </div>
                      <span 
                        className="px-2.5 py-1 rounded-lg text-xs font-mono font-bold border shadow-xs"
                        style={{
                          backgroundColor: `${highlight.hex}15`,
                          borderColor: `${highlight.hex}30`,
                          color: highlight.hex,
                        }}
                      >
                        {session.averageWpm} WPM
                      </span>
                    </div>
                  </div>
                ))}
              </div>
            ) : (
              <p className={`text-xs ${theme.textMuted} italic py-2`}>
                No completed reading sessions yet. Sessions are recorded automatically when you read and pause.
              </p>
            )}
          </div>
        </div>

        {/* Modal Footer */}
        <div className={`flex items-center justify-between px-6 py-3 border-t ${theme.borderClass} ${theme.accentSurface} shrink-0`}>
          <div>
            {showConfirmReset ? (
              <div className="flex items-center gap-2">
                <span className="text-xs text-rose-400 font-medium">
                  Clear all recorded reading stats?
                </span>
                <button
                  type="button"
                  onClick={() => {
                    onClearStats();
                    setShowConfirmReset(false);
                  }}
                  className="px-2.5 py-1 rounded-lg text-xs font-semibold bg-rose-500 text-white hover:bg-rose-600 transition-colors"
                >
                  Yes, Reset
                </button>
                <button
                  type="button"
                  onClick={() => setShowConfirmReset(false)}
                  className={`px-2 py-1 rounded-lg text-xs font-medium ${theme.textMuted} hover:${theme.textPrimary}`}
                >
                  Cancel
                </button>
              </div>
            ) : (
              <button
                type="button"
                onClick={() => setShowConfirmReset(true)}
                className={`flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium text-rose-400 hover:bg-rose-500/10 border border-transparent hover:border-rose-500/20 transition-colors`}
              >
                <RotateCcw className="w-3.5 h-3.5" />
                <span>Reset Statistics</span>
              </button>
            )}
          </div>

          <button
            id="done-reading-stats-btn"
            type="button"
            onClick={onClose}
            className="px-5 py-2 rounded-xl font-semibold text-xs transition-transform active:scale-95 shadow-md"
            style={{
              backgroundColor: highlightTokens.solidBgHex,
              color: highlightTokens.solidTextHex,
            }}
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
};
