/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import React, { useEffect, useMemo, useCallback, useRef } from 'react';
import { ResolvedDocumentPosition } from './types';
import { SAMPLE_TEXTS } from './data/sampleTexts';
import { parseTextIntoWords, isRtlText } from './utils/textParser';
import { logDevDiagnostic } from './utils/performanceDiagnostics';
import { HIGHLIGHT_COLORS, getTheme } from './utils/themeStyles';
import { Header } from './components/Header';
import { RSVPReader } from './components/RSVPReader';
import { FlowReader } from './components/FlowReader';
import { DocumentSidebar } from './components/DocumentSidebar';
import { SettingsDrawer } from './components/SettingsDrawer';
import { ExtensionHubModal } from './components/ExtensionHubModal';
import { FocusTimerModal } from './components/FocusTimerModal';
import { FocusMilestoneModal } from './components/FocusMilestoneModal';
import { ReadingStatsModal } from './components/ReadingStatsModal';
import { useReadingHeatmap } from './hooks/useReadingHeatmap';
import { useSmartAutoPause, AutoPauseReason } from './hooks/useSmartAutoPause';
import { useControlsIdle } from './hooks/useControlsIdle';
import { useReaderWindow } from './hooks/useReaderWindow';
import { useGlobalKeyboardShortcuts } from './hooks/useGlobalKeyboardShortcuts';
import { useFocusTimer } from './hooks/useFocusTimer';
import { useWindowImportAndCapture } from './hooks/useWindowImportAndCapture';
import { useDocumentLifecycle } from './hooks/useDocumentLifecycle';
import { useTtsDownloadStatus } from './hooks/useTtsDownloadStatus';
import { ReaderStoreProvider, useReaderStore } from './store/ReaderStoreContext';
import { calculateWarmupStatus, WARMUP_TOTAL_WORDS } from './utils/smartPacing';
import { Zap, Upload, Undo2, AlertCircle } from 'lucide-react';

function ReaderAppShell() {
  const {
    state,
    dispatch,
    isAnyModalOpen,
    updateSettings,
    resetDefaults,
    showToast,
  } = useReaderStore();

  const {
    settings,
    viewMode,
    currentTitle,
    savedDocs,
    activeDocId,
    activeMetadata,
    activeStructure,
    currentIndex,
    isPlaying,
    isAutoPaused,
    autoPauseReason,
    sessionWordsRead,
    isFullscreen,
    isSidebarOpen,
    sidebarActiveTab,
    isSettingsOpen,
    isExtensionHubOpen,
    extensionHubInitialTab,
    isTimerModalOpen,
    isStatsModalOpen,
    isMilestoneModalOpen,
    toastNotification,
  } = state;

  // 1. Document persistence, IndexedDB hydration, history undo-delete & debounced index writes
  const {
    activeDocumentHandle,
    handleApplyText,
    handleImportDocument,
    handleDeleteDocument,
    handleIndexChange,
  } = useDocumentLifecycle();

  // 2. Focus Session Timer & Milestones
  const focusTimer = useFocusTimer();

  // 3. TTS fallback notices & one-time Kokoro/Kitten model download progress
  const { kokoroDownloadProgress, kittenDownloadProgress } = useTtsDownloadStatus();

  // 4. Window drag-and-drop, global clipboard paste & Chrome extension captured text
  const importCapture = useWindowImportAndCapture({
    onApplyCapturedText: handleApplyText,
  });

  // Warm-up Mode Session Tracking
  const sessionWordsReadRef = useRef(sessionWordsRead);
  sessionWordsReadRef.current = sessionWordsRead;

  const restartUndoRef = useRef<{
    documentId: string;
    previousIndex: number;
    previousSessionWordsRead: number;
  } | null>(null);

  useEffect(() => {
    if (restartUndoRef.current && restartUndoRef.current.documentId !== activeDocId) {
      restartUndoRef.current = null;
      dispatch({ type: 'SET_CAN_UNDO_RESTART', canUndo: false });
    }
  }, [activeDocId, dispatch]);

  const warmupStatus = useMemo(() => {
    return calculateWarmupStatus(
      settings.wpm,
      settings.warmupMode,
      settings.warmupStartWpm || 180,
      sessionWordsRead
    );
  }, [sessionWordsRead, settings.warmupStartWpm, settings.wpm, settings.warmupMode]);

  const handleWordStep = useCallback(() => {
    dispatch({ type: 'INCREMENT_SESSION_WORDS_READ' });
  }, [dispatch]);

  const handleSkipWarmup = useCallback(() => {
    dispatch({ type: 'SET_SESSION_WORDS_READ', count: WARMUP_TOTAL_WORDS });
  }, [dispatch]);

  const handleResetWarmup = useCallback(() => {
    dispatch({ type: 'SET_SESSION_WORDS_READ', count: 0 });
  }, [dispatch]);

  // Windowed Reader Hook with chunk caching & prefetching
  const fallbackSampleWords = useMemo(() => {
    return parseTextIntoWords(SAMPLE_TEXTS[0].text, settings.highlightStyle);
  }, [settings.highlightStyle]);

  const readerWindow = useReaderWindow({
    handle: activeDocumentHandle,
    currentIndex,
    fallbackWords: fallbackSampleWords,
    highlightStyle: settings.highlightStyle,
  });

  const parsedWords = readerWindow.windowWords;
  const totalWords = readerWindow.totalWords;

  // Keep index within bounds of total document words
  useEffect(() => {
    if (totalWords > 0 && currentIndex >= totalWords) {
      dispatch({ type: 'SET_CURRENT_INDEX', index: 0 });
    }
  }, [totalWords, currentIndex, dispatch]);

  // Dev-only timing instrumentation for initial reader render
  const lastRenderedDocRef = useRef<string | null>(null);
  useEffect(() => {
    if (lastRenderedDocRef.current !== activeDocId) {
      lastRenderedDocRef.current = activeDocId;
      const start = performance.now();
      requestAnimationFrame(() => {
        const durationMs = Math.round((performance.now() - start) * 100) / 100;
        logDevDiagnostic('initial reader render', {
          durationMs,
          totalWords,
          activeDocId,
        });
      });
    }
  }, [activeDocId, totalWords]);

  // Playback & Smart Auto-Pause coordination refs
  const currentIndexRef = useRef(currentIndex);
  currentIndexRef.current = currentIndex;

  const totalWordsRef = useRef(totalWords);
  totalWordsRef.current = totalWords;

  const isPlayingRef = useRef(isPlaying);
  isPlayingRef.current = isPlaying;

  const isAutoPausedRef = useRef(isAutoPaused);
  isAutoPausedRef.current = isAutoPaused;

  const resetCurrentRunRef = useRef<() => void>(() => {});

  const handleAutoPause = useCallback(
    (reason: AutoPauseReason) => {
      isPlayingRef.current = false;
      isAutoPausedRef.current = true;
      dispatch({ type: 'SET_IS_PLAYING', isPlaying: false });
      dispatch({ type: 'SET_AUTO_PAUSE', isAutoPaused: true, reason });
      focusTimer.freezeForAutoPause();

      const reasonText = reason === 'mouse' ? 'cursor left window' : 'window lost focus';
      showToast(`⏸️ Smart Auto-Paused (${reasonText})`);
    },
    [dispatch, focusTimer.freezeForAutoPause, showToast]
  );

  const executeResume = useCallback(() => {
    isAutoPausedRef.current = false;
    isPlayingRef.current = true;
    dispatch({ type: 'SET_AUTO_PAUSE', isAutoPaused: false, reason: null });
    focusTimer.resumeFromAutoPause();

    if (currentIndexRef.current >= totalWordsRef.current - 1) {
      resetCurrentRunRef.current();
      handleIndexChange(0);
    }

    dispatch({ type: 'SET_IS_PLAYING', isPlaying: true });
  }, [dispatch, focusTimer.resumeFromAutoPause, handleIndexChange]);

  const smartAutoPause = useSmartAutoPause({
    isPlaying,
    enabled: settings.smartAutoPause !== false,
    onAutoPause: handleAutoPause,
    onResumeQueued: executeResume,
  });

  // Canonical Navigation Handler across Overview, Minimap, Jump, & Chapters
  const handleNavigateToPosition = useCallback(
    async (target: ResolvedDocumentPosition | { globalWordIndex: number }) => {
      const targetIdx = Math.max(0, target.globalWordIndex);
      smartAutoPause.cancelQueuedPlay();
      handleIndexChange(targetIdx);
      isPlayingRef.current = false;
      dispatch({ type: 'SET_IS_PLAYING', isPlaying: false });
      try {
        await activeDocumentHandle.updateProgress(targetIdx);
        if (activeDocumentHandle.resolveWordIndex) {
          const resolved = await activeDocumentHandle.resolveWordIndex(targetIdx);
          dispatch({
            type: 'SET_NAVIGATION_STATE',
            navigationState: {
              documentId: activeDocId,
              position: { kind: 'word', wordIndex: targetIdx },
              resolvedPosition: resolved,
              viewMode,
            },
          });
        }
      } catch (err) {
        console.warn('Error updating position in handle:', err);
      }
    },
    [activeDocumentHandle, activeDocId, dispatch, handleIndexChange, smartAutoPause, viewMode]
  );

  const handleStartFromBeginning = useCallback(() => {
    handleNavigateToPosition({ globalWordIndex: 0 });
  }, [handleNavigateToPosition]);

  const handleResumePlay = useCallback(() => {
    smartAutoPause.consumeRecentQueuedResume();
    const result = smartAutoPause.requestPlay('click');
    if (result === 'immediate') {
      executeResume();
    }
  }, [executeResume, smartAutoPause]);

  const handlePlayPointerDown = useCallback(() => {
    if (isAutoPausedRef.current || !isPlayingRef.current) {
      smartAutoPause.queuePlayIfTransitioning();
    }
  }, [smartAutoPause]);

  const handleTogglePlay = useCallback(() => {
    if (smartAutoPause.consumeRecentQueuedResume()) {
      return;
    }

    if (isAutoPausedRef.current || !isPlayingRef.current) {
      const result = smartAutoPause.requestPlay('click');
      if (result === 'immediate') {
        executeResume();
      }
      return;
    }

    smartAutoPause.cancelQueuedPlay();
    focusTimer.clearAutoPauseResumeFlag();
    isAutoPausedRef.current = false;
    isPlayingRef.current = false;
    dispatch({ type: 'SET_AUTO_PAUSE', isAutoPaused: false, reason: null });
    dispatch({ type: 'SET_IS_PLAYING', isPlaying: false });
  }, [dispatch, executeResume, focusTimer.clearAutoPauseResumeFlag, smartAutoPause]);

  const handleUndoRestart = useCallback(() => {
    const snapshot = restartUndoRef.current;
    if (!snapshot || snapshot.documentId !== activeDocId) return;

    restartUndoRef.current = null;
    dispatch({ type: 'SET_CAN_UNDO_RESTART', canUndo: false });
    dispatch({ type: 'SET_SESSION_WORDS_READ', count: snapshot.previousSessionWordsRead });
    handleIndexChange(snapshot.previousIndex);
    showToast(`Restored position (word ${snapshot.previousIndex + 1})`, {
      durationMs: 3000,
      bypassDnd: true,
    });
  }, [activeDocId, dispatch, handleIndexChange, showToast]);

  const handleRestart = useCallback(() => {
    const previousIndex = currentIndexRef.current;
    const previousSessionWordsRead = sessionWordsReadRef.current;

    smartAutoPause.cancelQueuedPlay();
    isAutoPausedRef.current = false;
    isPlayingRef.current = false;
    dispatch({ type: 'SET_AUTO_PAUSE', isAutoPaused: false, reason: null });
    dispatch({ type: 'SET_IS_PLAYING', isPlaying: false });
    dispatch({ type: 'SET_SESSION_WORDS_READ', count: 0 });
    resetCurrentRunRef.current();
    handleIndexChange(0);

    if (previousIndex > 0 || previousSessionWordsRead > 0) {
      restartUndoRef.current = {
        documentId: activeDocId,
        previousIndex,
        previousSessionWordsRead,
      };
      dispatch({ type: 'SET_CAN_UNDO_RESTART', canUndo: true });
      showToast(`Restarted from beginning (was at word ${previousIndex + 1})`, {
        actionLabel: 'Undo',
        actionTitle: 'Undo restart (Ctrl/Cmd + Z)',
        onAction: () => {
          const snap = restartUndoRef.current;
          if (!snap || snap.documentId !== activeDocId) return;
          restartUndoRef.current = null;
          dispatch({ type: 'SET_CAN_UNDO_RESTART', canUndo: false });
          dispatch({ type: 'SET_SESSION_WORDS_READ', count: snap.previousSessionWordsRead });
          handleIndexChange(snap.previousIndex);
          showToast(`Restored position (word ${snap.previousIndex + 1})`, {
            durationMs: 3000,
            bypassDnd: true,
          });
        },
        durationMs: 8000,
        bypassDnd: true,
      });
    }
  }, [activeDocId, dispatch, handleIndexChange, showToast, smartAutoPause]);

  // Fullscreen toggle
  const handleToggleFullscreen = useCallback(() => {
    if (!document.fullscreenElement) {
      document.documentElement.requestFullscreen().catch(() => {});
      dispatch({ type: 'SET_IS_FULLSCREEN', isFullscreen: true });
    } else {
      document.exitFullscreen().catch(() => {});
      dispatch({ type: 'SET_IS_FULLSCREEN', isFullscreen: false });
    }
  }, [dispatch]);

  useEffect(() => {
    const onFsChange = () => {
      dispatch({ type: 'SET_IS_FULLSCREEN', isFullscreen: Boolean(document.fullscreenElement) });
    };
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, [dispatch]);

  // 5. Global Keyboard Shortcuts
  useGlobalKeyboardShortcuts({
    totalWords,
    onTogglePlay: handleTogglePlay,
    onIndexChange: handleIndexChange,
    onRestart: handleRestart,
    onUndoRestart: handleUndoRestart,
    onToggleFullscreen: handleToggleFullscreen,
  });

  const isIdle = useControlsIdle({
    isPlaying,
    isAnyModalOpen,
  });

  const currentThemeConfig = getTheme(settings.theme);

  // Heatmap Dwell Time & Complexity Tracking Engine
  const {
    heatmapData,
    statsSummary,
    currentRunStats,
    resetCurrentRun,
    resetHeatmap,
    clearAllStats,
  } = useReadingHeatmap({
    words: parsedWords,
    totalWords,
    currentIndex,
    isPlaying,
    wpm: settings.wpm,
    documentTitle: currentTitle,
    documentId: activeDocId,
    isIdle: false,
    isAutoPaused,
    warmupStatus,
  });
  resetCurrentRunRef.current = resetCurrentRun;

  // Smart detection of input text language: Farsi vs English
  const isCurrentTextFarsi = useMemo(() => {
    if (activeMetadata?.direction === 'rtl') return true;
    if (activeMetadata?.title && isRtlText(activeMetadata.title)) return true;
    if (settings.fontFamily === 'vazirmatn') return true;
    if (typeof settings.speechVoiceURI === 'string' && settings.speechVoiceURI.startsWith('farsi-')) {
      return true;
    }
    return false;
  }, [activeMetadata, settings.fontFamily, settings.speechVoiceURI]);

  const highlightHex = HIGHLIGHT_COLORS[settings.highlightColor]?.hex || '#ef4444';

  return (
    <div
      id="adhd-reader-app"
      className={`h-screen max-h-screen overflow-hidden flex flex-col ${currentThemeConfig.bgClass} ${currentThemeConfig.textPrimary} transition-colors duration-200`}
    >
      {/* Toast Notification (with optional error styling or Undo action) */}
      {toastNotification && (
        <div
          id="app-toast-notification"
          role={toastNotification.variant === 'error' ? 'alert' : 'status'}
          aria-live={toastNotification.variant === 'error' ? 'assertive' : 'polite'}
          data-toast-variant={toastNotification.variant || 'default'}
          className={`fixed top-16 right-4 z-[70] flex items-center gap-3 px-4 py-2.5 rounded-xl max-w-md shadow-2xl animate-in slide-in-from-top-2 duration-200 ${
            toastNotification.variant === 'error'
              ? 'bg-red-950/95 border border-red-500 text-red-50'
              : 'bg-slate-900 border border-red-500/50 text-white'
          }`}
        >
          {toastNotification.variant === 'error' ? (
            <AlertCircle className="w-4 h-4 text-red-400 shrink-0" />
          ) : (
            <Zap className="w-4 h-4 text-red-500 fill-red-500 animate-pulse shrink-0" />
          )}
          <span className="text-xs font-semibold">{toastNotification.message}</span>
          {toastNotification.actionLabel && toastNotification.onAction && (
            <button
              id="toast-undo-btn"
              type="button"
              onClick={toastNotification.onAction}
              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-red-500 hover:bg-red-400 text-white text-xs font-bold transition-colors cursor-pointer shrink-0 select-none"
              title={toastNotification.actionTitle || toastNotification.actionLabel}
            >
              <Undo2 className="w-3.5 h-3.5" />
              <span>{toastNotification.actionLabel}</span>
            </button>
          )}
        </div>
      )}

      {/* Top Navigation / Header */}
      {!isFullscreen && (
        <Header
          settings={settings}
          onUpdateSettings={updateSettings}
          viewMode={viewMode}
          onToggleViewMode={(mode) => dispatch({ type: 'SET_VIEW_MODE', viewMode: mode })}
          onOpenTextInput={() =>
            dispatch({ type: 'SET_SIDEBAR_OPEN', open: true, tab: 'input' })
          }
          onOpenSidebar={() =>
            dispatch({ type: 'SET_SIDEBAR_OPEN', open: true, tab: 'overview' })
          }
          onOpenSettings={() => dispatch({ type: 'SET_SETTINGS_OPEN', open: true })}
          onOpenShortcuts={() =>
            dispatch({ type: 'SET_EXTENSION_HUB_OPEN', open: true, tab: 'shortcuts' })
          }
          isFullscreen={isFullscreen}
          onToggleFullscreen={handleToggleFullscreen}
          currentTitle={currentTitle}
          isIdle={isIdle}
          timerFormatted={focusTimer.timerFormatted}
          isTimerRunning={focusTimer.isTimerRunning}
          isTimerSet={focusTimer.isTimerSet}
          onOpenTimerModal={() => dispatch({ type: 'SET_TIMER_MODAL_OPEN', open: true })}
          onOpenStatsModal={() => dispatch({ type: 'SET_STATS_MODAL_OPEN', open: true })}
        />
      )}

      {/* Main Interactive Stage */}
      <main className="flex-1 flex flex-col relative w-full h-full min-h-0 overflow-hidden">
        {viewMode === 'rsvp' ? (
          <RSVPReader
            words={parsedWords}
            totalWords={totalWords}
            handle={activeDocumentHandle}
            getWordsSlice={readerWindow.getWordsSlice}
            currentIndex={currentIndex}
            onIndexChange={handleIndexChange}
            isPlaying={isPlaying}
            onTogglePlay={handleTogglePlay}
            settings={settings}
            onUpdateSettings={updateSettings}
            onRestart={handleRestart}
            isIdle={isIdle}
            heatmapData={heatmapData}
            onResetHeatmap={resetHeatmap}
            onOpenStatsModal={() => dispatch({ type: 'SET_STATS_MODAL_OPEN', open: true })}
            isAutoPaused={isAutoPaused}
            autoPauseReason={autoPauseReason}
            onResume={handleResumePlay}
            onPlayPointerDown={handlePlayPointerDown}
            warmupStatus={warmupStatus}
            onWordStep={handleWordStep}
            onSkipWarmup={handleSkipWarmup}
            onResetWarmup={handleResetWarmup}
            onSwitchToFlow={() => dispatch({ type: 'SET_VIEW_MODE', viewMode: 'flow' })}
            actualWpm={currentRunStats.actualWpm}
          />
        ) : (
          <FlowReader
            words={parsedWords}
            totalWords={totalWords}
            handle={activeDocumentHandle}
            getWordsSlice={readerWindow.getWordsSlice}
            currentIndex={currentIndex}
            onIndexChange={handleIndexChange}
            isPlaying={isPlaying}
            onTogglePlay={handleTogglePlay}
            settings={settings}
            onUpdateSettings={updateSettings}
            onRestart={handleRestart}
            onSwitchToRsvp={() => dispatch({ type: 'SET_VIEW_MODE', viewMode: 'rsvp' })}
            isIdle={isIdle}
            heatmapData={heatmapData}
            onResetHeatmap={resetHeatmap}
            onOpenStatsModal={() => dispatch({ type: 'SET_STATS_MODAL_OPEN', open: true })}
            warmupStatus={warmupStatus}
            onWordStep={handleWordStep}
            onSkipWarmup={handleSkipWarmup}
            onResetWarmup={handleResetWarmup}
            onPlayPointerDown={handlePlayPointerDown}
          />
        )}
      </main>

      {/* Persistent Bottom Edge Visual Heatmap Progress Line */}
      {settings.showHeatmapProgress !== false && heatmapData && (
        <div
          id="screen-bottom-heatmap-indicator"
          className="fixed bottom-0 inset-x-0 h-1 sm:h-1.5 z-30 transition-all duration-300 opacity-85 hover:opacity-100 pointer-events-none"
          style={{
            background: heatmapData.gradientCss,
            boxShadow: '0 -1px 6px rgba(0, 0, 0, 0.4)',
          }}
        >
          <div
            className="absolute top-0 bottom-0 w-2.5 -translate-x-1/2 bg-white shadow-md rounded-full"
            style={{
              left: `${totalWords > 0 ? (currentIndex / Math.max(1, totalWords - 1)) * 100 : 0}%`,
            }}
          />
        </div>
      )}

      {/* Left Sidebar: Merged Content & Overview + Universal Text Input Hub */}
      <DocumentSidebar
        isOpen={isSidebarOpen}
        onClose={() => dispatch({ type: 'SET_SIDEBAR_OPEN', open: false })}
        onOpen={(tab) => dispatch({ type: 'SET_SIDEBAR_OPEN', open: true, tab })}
        activeTab={sidebarActiveTab}
        onTabChange={(tab) => dispatch({ type: 'SET_SIDEBAR_TAB', tab })}
        documentId={activeDocId}
        handle={activeDocumentHandle}
        metadata={activeMetadata}
        structure={activeStructure}
        totalWords={totalWords}
        currentWordIndex={currentIndex}
        onNavigateToPosition={handleNavigateToPosition}
        onStartFromBeginning={handleStartFromBeginning}
        currentText=""
        currentTitle={currentTitle}
        onApplyText={handleApplyText}
        onImportDocument={handleImportDocument}
        savedDocuments={savedDocs}
        onDeleteDocument={handleDeleteDocument}
        onOpenExtensionHub={() => {
          dispatch({ type: 'SET_SIDEBAR_OPEN', open: false });
          dispatch({ type: 'SET_EXTENSION_HUB_OPEN', open: true, tab: 'simulator' });
        }}
        initialDroppedFile={importCapture.pendingDroppedFile}
        onClearDroppedFile={importCapture.clearDroppedFile}
        initialDroppedUrl={importCapture.pendingDroppedUrl}
        onClearDroppedUrl={importCapture.clearDroppedUrl}
        initialDroppedText={importCapture.pendingDroppedText}
        onClearDroppedText={importCapture.clearDroppedText}
        isWindowDragging={importCapture.isWindowDragging}
        isFullscreen={isFullscreen}
        settings={settings}
        isIdle={isIdle}
      />

      <ExtensionHubModal
        isOpen={isExtensionHubOpen}
        onClose={() => dispatch({ type: 'SET_EXTENSION_HUB_OPEN', open: false })}
        onApplyCapturedText={(text, title) => {
          handleApplyText(text, title || 'Captured Webpage Selection').then((saved) => {
            if (saved) {
              showToast(`⚡ Captured text loaded into Khoroos Reader!`);
            }
          });
        }}
        settings={settings}
        onUpdateSettings={updateSettings}
        initialTab={extensionHubInitialTab}
      />

      <SettingsDrawer
        isOpen={isSettingsOpen}
        onClose={() => dispatch({ type: 'SET_SETTINGS_OPEN', open: false })}
        settings={settings}
        onUpdateSettings={updateSettings}
        onResetDefaults={resetDefaults}
        onOpenTimerModal={() => dispatch({ type: 'SET_TIMER_MODAL_OPEN', open: true })}
        warmupStatus={warmupStatus}
        onResetWarmup={handleResetWarmup}
        isFarsiContent={isCurrentTextFarsi}
      />

      <FocusTimerModal
        isOpen={isTimerModalOpen}
        onClose={() => dispatch({ type: 'SET_TIMER_MODAL_OPEN', open: false })}
        secondsRemaining={focusTimer.timerSecondsRemaining}
        initialDurationSeconds={focusTimer.initialTimerDuration}
        isRunning={focusTimer.isTimerRunning}
        isSet={focusTimer.isTimerSet}
        onStart={focusTimer.handleStartTimer}
        onPause={focusTimer.handlePauseTimer}
        onResume={focusTimer.handleResumeTimer}
        onReset={focusTimer.handleResetTimer}
        onAdjustTime={focusTimer.handleAdjustTimer}
        doNotDisturb={settings.doNotDisturb}
        onToggleDoNotDisturb={(dnd) => updateSettings({ doNotDisturb: dnd })}
        theme={currentThemeConfig}
        highlightHex={highlightHex}
        onOpenMilestones={() => {
          dispatch({ type: 'SET_TIMER_MODAL_OPEN', open: false });
          dispatch({ type: 'SET_MILESTONE_MODAL_OPEN', open: true });
        }}
        unlockedMilestonesCount={focusTimer.milestonesData.unlockedMilestoneIds.length}
      />

      <FocusMilestoneModal
        isOpen={isMilestoneModalOpen}
        onClose={() => dispatch({ type: 'SET_MILESTONE_MODAL_OPEN', open: false })}
        milestonesData={focusTimer.milestonesData}
        newlyUnlockedMilestones={focusTimer.newlyUnlockedMilestones}
        completedSession={focusTimer.lastCelebratedSession}
        theme={currentThemeConfig}
        highlightHex={highlightHex}
        onStartBreak={focusTimer.handleStartBreak}
        onStartNextBlock={focusTimer.handleStartNextBlock}
      />

      <ReadingStatsModal
        isOpen={isStatsModalOpen}
        onClose={() => dispatch({ type: 'SET_STATS_MODAL_OPEN', open: false })}
        statsSummary={statsSummary}
        settings={settings}
        currentDocumentTitle={currentTitle}
        onClearStats={clearAllStats}
      />

      {/* Global Drag & Drop Overlay */}
      {importCapture.isWindowDragging && (
        <div
          id="window-drag-overlay"
          onClick={importCapture.clearWindowDrag}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs flex flex-col items-center justify-center p-6 pointer-events-none animate-in fade-in duration-150 sm:pl-[500px]"
        >
          <div className="p-7 rounded-3xl border-2 border-dashed border-red-500 bg-red-500/10 text-center max-w-md shadow-2xl backdrop-blur-md">
            <div className="w-14 h-14 rounded-2xl bg-red-500 text-white flex items-center justify-center mx-auto mb-3 shadow-lg shadow-red-500/30">
              <Upload className="w-7 h-7" />
            </div>
            <h2 className="text-lg font-bold text-white mb-1.5">Drop link or file to import</h2>
            <p className="text-xs text-slate-300 mb-3">
              Release anywhere to load directly into the Universal Input Hub
            </p>
            <div className="flex items-center justify-center gap-2.5 text-[11px] font-mono text-slate-400">
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">LINK / URL</span>
              <span>•</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">PDF</span>
              <span>•</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">TXT</span>
              <span>•</span>
              <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-300">MD</span>
            </div>
          </div>
        </div>
      )}

      {/* One-time Kokoro-82M (~92 MB) download progress indicator during playback */}
      {kokoroDownloadProgress.active && !isSettingsOpen && !isExtensionHubOpen && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 w-72 p-3 rounded-xl border border-blue-500/40 bg-slate-900/95 text-slate-100 shadow-2xl backdrop-blur-md space-y-1.5"
        >
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Caching Kokoro-82M (~92 MB)</span>
            <span className="font-mono tabular-nums text-blue-400">
              {kokoroDownloadProgress.percent}%
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-blue-500 transition-all duration-300"
              style={{ width: `${kokoroDownloadProgress.percent}%` }}
            />
          </div>
          {kokoroDownloadProgress.detail && (
            <div className="text-[10px] font-mono text-slate-400 truncate">
              {kokoroDownloadProgress.detail}
            </div>
          )}
        </div>
      )}

      {/* One-time KittenTTS v0.8 download progress indicator during playback */}
      {kittenDownloadProgress.active && !isSettingsOpen && !isExtensionHubOpen && (
        <div
          role="status"
          aria-live="polite"
          className="fixed bottom-5 right-5 z-50 w-72 p-3 rounded-xl border border-emerald-500/40 bg-slate-900/95 text-slate-100 shadow-2xl backdrop-blur-md space-y-1.5"
        >
          <div className="flex items-center justify-between text-xs font-semibold">
            <span>Caching KittenTTS ({kittenDownloadProgress.modelSize || 'micro'})</span>
            <span className="font-mono tabular-nums text-emerald-400">
              {kittenDownloadProgress.percent}%
            </span>
          </div>
          <div className="w-full h-1.5 rounded-full bg-slate-800 overflow-hidden">
            <div
              className="h-full bg-emerald-500 transition-all duration-300"
              style={{ width: `${kittenDownloadProgress.percent}%` }}
            />
          </div>
          {kittenDownloadProgress.detail && (
            <div className="text-[10px] font-mono text-slate-400 truncate">
              {kittenDownloadProgress.detail}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function App() {
  return (
    <ReaderStoreProvider>
      <ReaderAppShell />
    </ReaderStoreProvider>
  );
}
