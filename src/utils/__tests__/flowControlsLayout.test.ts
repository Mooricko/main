import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getNextNarrationRate,
  NARRATION_RATE_STEPS,
  resolveFlowControlsState,
} from '../flowControlsLayout';

test('manual reading starts with compact controls', () => {
  const state = resolveFlowControlsState({
    isPlaying: false,
    speechNarration: false,
    manualExpanded: false,
  });

  assert.equal(state.mode, 'compact');
  assert.equal(state.isExpanded, false);
  assert.equal(state.showHeatmap, false);
  assert.equal(state.showSpeedSlider, false);
  assert.equal(state.showMetronome, false);
  assert.equal(state.showNarrationControls, false);
  assert.equal(state.canToggleCompact, true);
});

test('starting auto-tracking reveals tracking controls (heatmap, speed, metronome) without narration-only controls', () => {
  const state = resolveFlowControlsState({
    isPlaying: true,
    speechNarration: false,
    manualExpanded: false,
  });

  assert.equal(state.mode, 'tracking');
  assert.equal(state.isExpanded, true);
  assert.equal(state.showHeatmap, true);
  assert.equal(state.showSpeedSlider, true);
  assert.equal(state.showMetronome, true);
  assert.equal(state.showNarrationControls, false);
  assert.equal(state.canToggleCompact, false);
});

test('enabling narration reveals narration controls (heatmap, speed, narration rate/volume) and omits unused metronome', () => {
  const pausedNarration = resolveFlowControlsState({
    isPlaying: false,
    speechNarration: true,
    manualExpanded: false,
  });

  assert.equal(pausedNarration.mode, 'narration');
  assert.equal(pausedNarration.isExpanded, true);
  assert.equal(pausedNarration.showHeatmap, true);
  assert.equal(pausedNarration.showSpeedSlider, true);
  assert.equal(pausedNarration.showMetronome, false);
  assert.equal(pausedNarration.showNarrationControls, true);

  const activeNarration = resolveFlowControlsState({
    isPlaying: true,
    speechNarration: true,
    manualExpanded: false,
  });
  assert.deepEqual(activeNarration, pausedNarration);
});

test('manual expand toggle reveals playback controls while paused and allows collapsing back to compact', () => {
  const expanded = resolveFlowControlsState({
    isPlaying: false,
    speechNarration: false,
    manualExpanded: true,
  });

  assert.equal(expanded.mode, 'tracking');
  assert.equal(expanded.isExpanded, true);
  assert.equal(expanded.showHeatmap, true);
  assert.equal(expanded.showSpeedSlider, true);
  assert.equal(expanded.showMetronome, true);
  assert.equal(expanded.canToggleCompact, true);
});

test('getNextNarrationRate cycles cleanly through valid speechRateMultiplier steps', () => {
  let rate: number = NARRATION_RATE_STEPS[0];
  for (let i = 1; i < NARRATION_RATE_STEPS.length; i++) {
    rate = getNextNarrationRate(rate);
    assert.equal(rate, NARRATION_RATE_STEPS[i]);
  }
  assert.equal(getNextNarrationRate(rate), NARRATION_RATE_STEPS[0]);
  assert.equal(getNextNarrationRate(0.9), 1.0);
  assert.equal(getNextNarrationRate(1.5), NARRATION_RATE_STEPS[0]);
});
