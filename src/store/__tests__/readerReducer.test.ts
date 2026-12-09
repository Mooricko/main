import test from 'node:test';
import assert from 'node:assert/strict';
import {
  readerReducer,
  createInitialReaderState,
  selectIsAnyModalOpen,
  DEFAULT_READER_SETTINGS,
  sanitizeStoredSettings,
} from '../readerReducer';

test('UPDATE_SETTINGS merges fields and syncs letterSpacingPreset with letterSpacing', () => {
  const initial = createInitialReaderState();

  const tightened = readerReducer(initial, {
    type: 'UPDATE_SETTINGS',
    updater: { letterSpacingPreset: 'compact' },
  });
  assert.equal(tightened.settings.letterSpacingPreset, 'compact');
  assert.equal(tightened.settings.letterSpacing, 0);

  const widened = readerReducer(tightened, {
    type: 'UPDATE_SETTINGS',
    updater: { letterSpacing: 0.06 },
  });
  assert.equal(widened.settings.letterSpacing, 0.06);
  assert.equal(widened.settings.letterSpacingPreset, 'generous');

  const reset = readerReducer(widened, { type: 'RESET_SETTINGS' });
  assert.deepEqual(reset.settings, DEFAULT_READER_SETTINGS);
});

test('sanitizeStoredSettings recovers from invalid values cleanly', () => {
  const sanitized = sanitizeStoredSettings({
    theme: 'nonexistent',
    highlightColor: 'invalid',
    fontFamily: 'missing',
    wpm: 10,
    chunkSize: 9,
    driftIntensity: 'extreme',
  });
  assert.equal(sanitized.theme, DEFAULT_READER_SETTINGS.theme);
  assert.equal(sanitized.highlightColor, DEFAULT_READER_SETTINGS.highlightColor);
  assert.equal(sanitized.fontFamily, DEFAULT_READER_SETTINGS.fontFamily);
  assert.equal(sanitized.wpm, DEFAULT_READER_SETTINGS.wpm);
  assert.equal(sanitized.chunkSize, 1);
  assert.equal(sanitized.driftIntensity, 'moderate');
});

test('modal and sidebar transitions update selectIsAnyModalOpen accurately', () => {
  let state = createInitialReaderState();
  assert.equal(selectIsAnyModalOpen(state), false);

  state = readerReducer(state, { type: 'SET_SETTINGS_OPEN', open: true });
  assert.equal(selectIsAnyModalOpen(state), true);

  state = readerReducer(state, { type: 'OPEN_INPUT_HUB_AND_CLOSE_MODALS' });
  assert.equal(state.isSettingsOpen, false);
  assert.equal(state.isSidebarOpen, true);
  assert.equal(state.sidebarActiveTab, 'input');
  assert.equal(selectIsAnyModalOpen(state), true);

  state = readerReducer(state, { type: 'CLOSE_ALL_MODALS' });
  assert.equal(selectIsAnyModalOpen(state), false);

  state = readerReducer(state, { type: 'TOGGLE_EXTENSION_HUB_SHORTCUTS' });
  assert.equal(state.isExtensionHubOpen, true);
  assert.equal(state.extensionHubInitialTab, 'shortcuts');
});

test('BEGIN_APPLY_DOCUMENT atomically resets playback and updates active document', () => {
  let state = createInitialReaderState();
  state = readerReducer(state, { type: 'SET_IS_PLAYING', isPlaying: true });
  state = readerReducer(state, { type: 'SET_CURRENT_INDEX', index: 42 });
  state = readerReducer(state, { type: 'SET_SESSION_WORDS_READ', count: 120 });

  const next = readerReducer(state, {
    type: 'BEGIN_APPLY_DOCUMENT',
    docId: 'doc-new',
    title: 'New Article',
  });

  assert.equal(next.activeDocId, 'doc-new');
  assert.equal(next.currentTitle, 'New Article');
  assert.equal(next.currentIndex, 0);
  assert.equal(next.isPlaying, false);
  assert.equal(next.sessionWordsRead, 0);
});

test('CLEAR_TOAST_BY_ID only clears matching toast id', () => {
  let state = createInitialReaderState();
  state = readerReducer(state, {
    type: 'SET_TOAST',
    toast: { id: 2, message: 'Save failed', variant: 'error' },
  });

  const unchanged = readerReducer(state, { type: 'CLEAR_TOAST_BY_ID', id: 1 });
  assert.equal(unchanged.toastNotification?.id, 2);

  const cleared = readerReducer(state, { type: 'CLEAR_TOAST_BY_ID', id: 2 });
  assert.equal(cleared.toastNotification, null);
});
