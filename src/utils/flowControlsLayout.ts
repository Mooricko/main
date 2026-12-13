/**
 * Activity-driven layout state for FlowReader's bottom controls bar.
 *
 * Manual reading stays compact so prose gets maximum vertical space.
 * Starting auto-tracking or enabling voice narration automatically reveals
 * the controls relevant to that specific activity.
 */

export type FlowControlsMode = 'compact' | 'tracking' | 'narration';

export interface FlowControlsStateInput {
  isPlaying: boolean;
  speechNarration: boolean;
  manualExpanded: boolean;
}

export interface FlowControlsState {
  mode: FlowControlsMode;
  isExpanded: boolean;
  showHeatmap: boolean;
  showSpeedSlider: boolean;
  showMetronome: boolean;
  showNarrationControls: boolean;
  canToggleCompact: boolean;
}

export const NARRATION_RATE_STEPS = [0.8, 1.0, 1.15, 1.3] as const;

export function resolveFlowControlsState(
  input: FlowControlsStateInput
): FlowControlsState {
  const { isPlaying, speechNarration, manualExpanded } = input;

  if (speechNarration) {
    return {
      mode: 'narration',
      isExpanded: true,
      showHeatmap: true,
      showSpeedSlider: true,
      showMetronome: false,
      showNarrationControls: true,
      canToggleCompact: false,
    };
  }

  if (isPlaying) {
    return {
      mode: 'tracking',
      isExpanded: true,
      showHeatmap: true,
      showSpeedSlider: true,
      showMetronome: true,
      showNarrationControls: false,
      canToggleCompact: false,
    };
  }

  if (manualExpanded) {
    return {
      mode: 'tracking',
      isExpanded: true,
      showHeatmap: true,
      showSpeedSlider: true,
      showMetronome: true,
      showNarrationControls: false,
      canToggleCompact: true,
    };
  }

  return {
    mode: 'compact',
    isExpanded: false,
    showHeatmap: false,
    showSpeedSlider: false,
    showMetronome: false,
    showNarrationControls: false,
    canToggleCompact: true,
  };
}

export function getNextNarrationRate(currentRate: number): number {
  const safeCurrent = Number.isFinite(currentRate) ? currentRate : 1.0;
  const idx = NARRATION_RATE_STEPS.findIndex(
    (step) => Math.abs(step - safeCurrent) < 0.05
  );
  if (idx === -1) {
    const nextHigher = NARRATION_RATE_STEPS.find((step) => step > safeCurrent);
    return nextHigher ?? NARRATION_RATE_STEPS[0];
  }
  return NARRATION_RATE_STEPS[(idx + 1) % NARRATION_RATE_STEPS.length];
}
