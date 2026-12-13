export interface FilePickerFocusControllerOptions {
  restoreFocus: () => void;
  fallbackDelayMs?: number;
  scheduleTimeout?: (callback: () => void, delayMs: number) => ReturnType<typeof setTimeout>;
  cancelTimeout?: (id: ReturnType<typeof setTimeout>) => void;
}

export interface FilePickerFocusController {
  markPickerOpened: () => void;
  handleFileChange: (hasFile: boolean) => void;
  handlePickerCancel: () => void;
  handleWindowFocus: () => void;
  isAwaitingResult: () => boolean;
  dispose: () => void;
}

/**
 * Coordinates focus restoration back to the file-chooser control when the native
 * file picker is cancelled.
 *
 * Uses the standard `<input type="file">` `cancel` event when available and falls
 * back to a short delayed `window` `focus` check for browsers or environments
 * that close the picker without firing `cancel`.
 */
export function createFilePickerFocusController({
  restoreFocus,
  fallbackDelayMs = 150,
  scheduleTimeout = (cb, ms) => setTimeout(cb, ms),
  cancelTimeout = (id) => clearTimeout(id),
}: FilePickerFocusControllerOptions): FilePickerFocusController {
  let awaitingResult = false;
  let fallbackTimer: ReturnType<typeof setTimeout> | null = null;

  const clearFallbackTimer = () => {
    if (fallbackTimer !== null) {
      cancelTimeout(fallbackTimer);
      fallbackTimer = null;
    }
  };

  return {
    markPickerOpened() {
      clearFallbackTimer();
      awaitingResult = true;
    },

    handleFileChange(hasFile: boolean) {
      clearFallbackTimer();
      const wasAwaiting = awaitingResult;
      awaitingResult = false;
      if (!hasFile && wasAwaiting) {
        restoreFocus();
      }
    },

    handlePickerCancel() {
      clearFallbackTimer();
      awaitingResult = false;
      restoreFocus();
    },

    handleWindowFocus() {
      if (!awaitingResult) return;
      clearFallbackTimer();
      fallbackTimer = scheduleTimeout(() => {
        fallbackTimer = null;
        if (!awaitingResult) return;
        awaitingResult = false;
        restoreFocus();
      }, fallbackDelayMs);
    },

    isAwaitingResult() {
      return awaitingResult;
    },

    dispose() {
      clearFallbackTimer();
      awaitingResult = false;
    },
  };
}
