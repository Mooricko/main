import { useState, useEffect, useRef, useCallback, useMemo } from 'react';
import {
  getFocusMilestonesData,
  recordFocusBlockCompleted,
  FocusMilestonesData,
  FocusMilestone,
  FocusCompletedSession,
} from '../services/focus/focusMilestoneService';
import { HIGHLIGHT_COLORS } from '../utils/themeStyles';
import { triggerFocusBlockConfetti } from '../utils/confettiCelebration';
import { useReaderStore } from '../store/ReaderStoreContext';

export interface FocusTimerController {
  timerSecondsRemaining: number;
  initialTimerDuration: number;
  isTimerRunning: boolean;
  isTimerSet: boolean;
  timerFormatted: string;
  milestonesData: FocusMilestonesData;
  newlyUnlockedMilestones: FocusMilestone[];
  lastCelebratedSession: FocusCompletedSession | undefined;
  handleStartTimer: (durationMinutes?: number, presetLabel?: string) => void;
  handleStartBreak: (minutes?: number) => void;
  handleStartNextBlock: (minutes?: number) => void;
  handlePauseTimer: () => void;
  handleResumeTimer: () => void;
  handleResetTimer: () => void;
  handleAdjustTimer: (deltaSeconds: number) => void;
  freezeForAutoPause: () => void;
  resumeFromAutoPause: () => void;
  clearAutoPauseResumeFlag: () => void;
}

/**
 * Manages the Focus Session Timer countdown, Smart Auto-Pause freeze/resume,
 * celebratory confetti, and Focus Milestones unlocking.
 */
export function useFocusTimer(): FocusTimerController {
  const { state, dispatch, showToast, setIsTimerSetForDnd } = useReaderStore();
  const { settings, currentIndex, isAutoPaused } = state;

  const [timerSecondsRemaining, setTimerSecondsRemaining] = useState<number>(0);
  const [initialTimerDuration, setInitialTimerDuration] = useState<number>(0);
  const [isTimerRunning, setIsTimerRunning] = useState(false);
  const [isTimerSet, setIsTimerSet] = useState(false);

  const timerIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const wasTimerRunningBeforeAutoPauseRef = useRef(false);

  const [milestonesData, setMilestonesData] = useState<FocusMilestonesData>(() =>
    getFocusMilestonesData()
  );
  const [newlyUnlockedMilestones, setNewlyUnlockedMilestones] = useState<FocusMilestone[]>([]);
  const [lastCelebratedSession, setLastCelebratedSession] = useState<
    FocusCompletedSession | undefined
  >(undefined);
  const focusBlockStartWordIndexRef = useRef<number>(0);
  const focusBlockPresetLabelRef = useRef<string>('');

  // Keep store DND awareness synced with timer active state
  useEffect(() => {
    setIsTimerSetForDnd(isTimerSet);
  }, [isTimerSet, setIsTimerSetForDnd]);

  // Countdown tick effect (halts while Smart Auto-Paused)
  useEffect(() => {
    if (isTimerRunning && timerSecondsRemaining > 0 && !isAutoPaused) {
      timerIntervalRef.current = setInterval(() => {
        setTimerSecondsRemaining((prev) => {
          if (prev <= 1) {
            if (timerIntervalRef.current) {
              clearInterval(timerIntervalRef.current);
            }
            setIsTimerRunning(false);
            setIsTimerSet(false);
            dispatch({ type: 'SET_IS_PLAYING', isPlaying: false });

            const completedDurationMins = Math.max(1, Math.round(initialTimerDuration / 60));
            const wordsReadInBlock = Math.max(
              0,
              currentIndex - focusBlockStartWordIndexRef.current
            );
            const avgWpm =
              wordsReadInBlock > 0 && completedDurationMins > 0
                ? Math.round(wordsReadInBlock / completedDurationMins)
                : settings.wpm;

            const currentHighlightHex =
              HIGHLIGHT_COLORS[settings.highlightColor]?.hex || '#ef4444';
            triggerFocusBlockConfetti(currentHighlightHex);

            const { data, newlyUnlocked } = recordFocusBlockCompleted({
              durationMinutes: completedDurationMins,
              presetLabel:
                focusBlockPresetLabelRef.current || `${completedDurationMins}m Focus Block`,
              wordsRead: wordsReadInBlock,
              avgWpm,
            });

            setMilestonesData(data);
            setNewlyUnlockedMilestones(newlyUnlocked);
            setLastCelebratedSession(data.lastCompletedSession);
            dispatch({ type: 'SET_MILESTONE_MODAL_OPEN', open: true });

            if (!settings.doNotDisturb) {
              showToast(
                newlyUnlocked.length > 0
                  ? `🎉 Focus block complete! Unlocked "${newlyUnlocked[0].title}" milestone!`
                  : '🎉 Focus reading block complete! Great job staying focused.',
                { durationMs: 5000, bypassDnd: true }
              );
            }
            return 0;
          }
          return prev - 1;
        });
      }, 1000);
    } else if (timerIntervalRef.current) {
      clearInterval(timerIntervalRef.current);
    }

    return () => {
      if (timerIntervalRef.current) {
        clearInterval(timerIntervalRef.current);
      }
    };
  }, [
    isTimerRunning,
    timerSecondsRemaining,
    isAutoPaused,
    initialTimerDuration,
    currentIndex,
    settings.highlightColor,
    settings.wpm,
    settings.doNotDisturb,
    dispatch,
    showToast,
  ]);

  const handleStartTimer = useCallback(
    (durationMinutes = 15, presetLabel?: string) => {
      const totalSecs = durationMinutes * 60;
      setInitialTimerDuration(totalSecs);
      setTimerSecondsRemaining(totalSecs);
      setIsTimerSet(true);
      setIsTimerRunning(true);
      focusBlockStartWordIndexRef.current = currentIndex;
      focusBlockPresetLabelRef.current = presetLabel || `${durationMinutes}m Focus Block`;
      if (!settings.doNotDisturb) {
        showToast(`⏱️ ${durationMinutes} min focus timer started`);
      }
    },
    [currentIndex, settings.doNotDisturb, showToast]
  );

  const handleStartBreak = useCallback(
    (minutes = 5) => {
      dispatch({ type: 'SET_IS_PLAYING', isPlaying: false });
      handleStartTimer(minutes, `${minutes}m Rest Break`);
      showToast(`☕ ${minutes} min break started. Relax and recharge!`);
    },
    [dispatch, handleStartTimer, showToast]
  );

  const handleStartNextBlock = useCallback(
    (minutes = 15) => {
      handleStartTimer(minutes, `${minutes}m Focus Block`);
    },
    [handleStartTimer]
  );

  const handlePauseTimer = useCallback(() => {
    setIsTimerRunning(false);
  }, []);

  const handleResumeTimer = useCallback(() => {
    if (timerSecondsRemaining > 0) {
      setIsTimerRunning(true);
    }
  }, [timerSecondsRemaining]);

  const handleResetTimer = useCallback(() => {
    setIsTimerRunning(false);
    setIsTimerSet(false);
    setTimerSecondsRemaining(0);
    setInitialTimerDuration(0);
  }, []);

  const handleAdjustTimer = useCallback((deltaSeconds: number) => {
    setTimerSecondsRemaining((prev) => Math.max(10, prev + deltaSeconds));
  }, []);

  const freezeForAutoPause = useCallback(() => {
    if (isTimerRunning) {
      wasTimerRunningBeforeAutoPauseRef.current = true;
      setIsTimerRunning(false);
    }
  }, [isTimerRunning]);

  const resumeFromAutoPause = useCallback(() => {
    if (wasTimerRunningBeforeAutoPauseRef.current && timerSecondsRemaining > 0) {
      setIsTimerRunning(true);
      wasTimerRunningBeforeAutoPauseRef.current = false;
    }
  }, [timerSecondsRemaining]);

  const clearAutoPauseResumeFlag = useCallback(() => {
    wasTimerRunningBeforeAutoPauseRef.current = false;
  }, []);

  const timerFormatted = useMemo(() => {
    const m = Math.floor(timerSecondsRemaining / 60);
    const s = timerSecondsRemaining % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  }, [timerSecondsRemaining]);

  return {
    timerSecondsRemaining,
    initialTimerDuration,
    isTimerRunning,
    isTimerSet,
    timerFormatted,
    milestonesData,
    newlyUnlockedMilestones,
    lastCelebratedSession,
    handleStartTimer,
    handleStartBreak,
    handleStartNextBlock,
    handlePauseTimer,
    handleResumeTimer,
    handleResetTimer,
    handleAdjustTimer,
    freezeForAutoPause,
    resumeFromAutoPause,
    clearAutoPauseResumeFlag,
  };
}
