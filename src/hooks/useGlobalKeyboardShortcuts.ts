import { useEffect } from 'react';
import {
  resolveKeyboardShortcut,
  extractShortcutKeyEvent,
} from '../utils/keyboardShortcuts';
import { useReaderStore } from '../store/ReaderStoreContext';

export interface UseGlobalKeyboardShortcutsOptions {
  totalWords: number;
  onTogglePlay: () => void;
  onIndexChange: (newIdx: number) => void;
  onRestart: () => void;
  onUndoRestart: () => void;
  onToggleFullscreen: () => void;
}

/**
 * Binds global reader keyboard shortcuts to `window` keydown events while delegating
 * resolution and interactive-control / modal guards to `resolveKeyboardShortcut`.
 */
export function useGlobalKeyboardShortcuts({
  totalWords,
  onTogglePlay,
  onIndexChange,
  onRestart,
  onUndoRestart,
  onToggleFullscreen,
}: UseGlobalKeyboardShortcutsOptions): void {
  const { state, dispatch, isAnyModalOpen, updateSettings, showToast } = useReaderStore();
  const {
    settings,
    viewMode,
    currentIndex,
    isExtensionHubOpen,
    canUndoRestart,
  } = state;

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const action = resolveKeyboardShortcut(extractShortcutKeyEvent(e), {
        isAnyModalOpen,
        isShortcutsModalOpen: isExtensionHubOpen,
        canUndoRestart,
      });

      if (!action) return;

      switch (action.type) {
        case 'open_input_hub':
          e.preventDefault();
          dispatch({ type: 'SET_SIDEBAR_OPEN', open: true, tab: 'input' });
          return;

        case 'undo_restart':
          e.preventDefault();
          onUndoRestart();
          return;

        case 'font_decrease':
          e.preventDefault();
          if (viewMode === 'flow') {
            const currentFlowSize = settings.flowFontSize || 22;
            const nextSize = Math.max(14, currentFlowSize - 2);
            updateSettings({ flowFontSize: nextSize });
            showToast(`🔤 Flow Font Size: ${nextSize}px`);
          } else {
            const nextSize = Math.max(20, settings.fontSize - 4);
            updateSettings({ fontSize: nextSize });
            showToast(`🔤 Font Size: ${nextSize}px`);
          }
          return;

        case 'font_increase':
          e.preventDefault();
          if (viewMode === 'flow') {
            const currentFlowSize = settings.flowFontSize || 22;
            const nextSize = Math.min(52, currentFlowSize + 2);
            updateSettings({ flowFontSize: nextSize });
            showToast(`🔤 Flow Font Size: ${nextSize}px`);
          } else {
            const nextSize = Math.min(100, settings.fontSize + 4);
            updateSettings({ fontSize: nextSize });
            showToast(`🔤 Font Size: ${nextSize}px`);
          }
          return;

        case 'toggle_play':
          e.preventDefault();
          onTogglePlay();
          return;

        case 'seek_relative':
          e.preventDefault();
          onIndexChange(Math.max(0, Math.min(totalWords - 1, currentIndex + action.delta)));
          return;

        case 'wpm_delta':
          e.preventDefault();
          updateSettings({
            wpm: Math.max(60, Math.min(1000, settings.wpm + action.delta)),
          });
          return;

        case 'restart':
          e.preventDefault();
          onRestart();
          return;

        case 'toggle_fullscreen':
          onToggleFullscreen();
          return;

        case 'toggle_view_mode':
          dispatch({ type: 'TOGGLE_VIEW_MODE' });
          return;

        case 'toggle_metronome':
          updateSettings({ metronomeSound: !settings.metronomeSound });
          return;

        case 'toggle_narration':
          updateSettings({ speechNarration: !settings.speechNarration });
          showToast(
            !settings.speechNarration
              ? '🎙️ Voice-Over Narration Enabled'
              : '🔇 Voice-Over Narration Disabled'
          );
          return;

        case 'toggle_timer_modal':
          dispatch({ type: 'TOGGLE_TIMER_MODAL' });
          return;

        case 'toggle_stats_modal':
          dispatch({ type: 'TOGGLE_STATS_MODAL' });
          return;

        case 'toggle_sidebar_overview':
          dispatch({ type: 'TOGGLE_SIDEBAR_OVERVIEW' });
          return;

        case 'toggle_theme':
          updateSettings({ theme: settings.theme === 'light' ? 'midnight' : 'light' });
          return;

        case 'toggle_shortcuts':
          e.preventDefault();
          dispatch({ type: 'TOGGLE_EXTENSION_HUB_SHORTCUTS' });
          return;

        case 'close_modals':
          dispatch({ type: 'CLOSE_ALL_MODALS' });
          return;
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [
    isAnyModalOpen,
    isExtensionHubOpen,
    canUndoRestart,
    onTogglePlay,
    onIndexChange,
    onRestart,
    onUndoRestart,
    onToggleFullscreen,
    settings.wpm,
    settings.metronomeSound,
    settings.speechNarration,
    settings.theme,
    settings.fontSize,
    settings.flowFontSize,
    viewMode,
    totalWords,
    currentIndex,
    updateSettings,
    showToast,
    dispatch,
  ]);
}
