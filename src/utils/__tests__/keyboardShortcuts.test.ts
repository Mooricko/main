import test from 'node:test';
import assert from 'node:assert/strict';
import {
  resolveKeyboardShortcut,
  extractShortcutKeyEvent,
  isInteractiveControlTarget,
  shouldHandleGlobalPaste,
  isEditableTextTarget,
  ShortcutContext,
  ShortcutKeyEventLike,
} from '../keyboardShortcuts';

const defaultCtx: ShortcutContext = {
  isAnyModalOpen: false,
  isShortcutsModalOpen: false,
  canUndoRestart: false,
};

function keyEvent(overrides: Partial<ShortcutKeyEventLike>): ShortcutKeyEventLike {
  return {
    key: '',
    code: '',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
    targetTagName: 'BODY',
    isContentEditable: false,
    ...overrides,
  };
}

test('plain R and CapsLock R never restart the document', () => {
  assert.equal(
    resolveKeyboardShortcut(keyEvent({ key: 'r', code: 'KeyR' }), defaultCtx),
    null
  );
  assert.equal(
    resolveKeyboardShortcut(keyEvent({ key: 'R', code: 'KeyR', shiftKey: false }), defaultCtx),
    null
  );
});

test('Shift + R triggers restart (and ignores key repeat)', () => {
  assert.deepEqual(
    resolveKeyboardShortcut(keyEvent({ key: 'R', code: 'KeyR', shiftKey: true }), defaultCtx),
    { type: 'restart' }
  );
  assert.equal(
    resolveKeyboardShortcut(
      keyEvent({ key: 'R', code: 'KeyR', shiftKey: true, repeat: true }),
      defaultCtx
    ),
    null
  );
});

test('Ctrl/Cmd + Z undoes a recent restart only when an undo snapshot is available', () => {
  assert.equal(
    resolveKeyboardShortcut(
      keyEvent({ key: 'z', code: 'KeyZ', ctrlKey: true }),
      { ...defaultCtx, canUndoRestart: false }
    ),
    null
  );
  assert.deepEqual(
    resolveKeyboardShortcut(
      keyEvent({ key: 'z', code: 'KeyZ', ctrlKey: true }),
      { ...defaultCtx, canUndoRestart: true }
    ),
    { type: 'undo_restart' }
  );
  assert.deepEqual(
    resolveKeyboardShortcut(
      keyEvent({ key: 'z', code: 'KeyZ', metaKey: true }),
      { ...defaultCtx, canUndoRestart: true }
    ),
    { type: 'undo_restart' }
  );
});

test('browser modifier shortcuts (Ctrl/Cmd/Alt) never fall through to single-key reader shortcuts', () => {
  const blockedCombos: Array<Partial<ShortcutKeyEventLike>> = [
    { key: 'r', code: 'KeyR', ctrlKey: true },
    { key: 'r', code: 'KeyR', metaKey: true },
    { key: 'R', code: 'KeyR', metaKey: true, shiftKey: true },
    { key: 'f', code: 'KeyF', ctrlKey: true },
    { key: 'f', code: 'KeyF', metaKey: true },
    { key: 's', code: 'KeyS', ctrlKey: true },
    { key: 't', code: 'KeyT', metaKey: true },
    { key: 'a', code: 'KeyA', ctrlKey: true },
    { key: 'd', code: 'KeyD', metaKey: true },
    { key: 'm', code: 'KeyM', metaKey: true },
    { key: 'ArrowLeft', code: 'ArrowLeft', altKey: true },
    { key: 'ArrowRight', code: 'ArrowRight', metaKey: true },
  ];

  for (const combo of blockedCombos) {
    assert.equal(
      resolveKeyboardShortcut(keyEvent(combo), defaultCtx),
      null,
      `Expected modifier combo ${JSON.stringify(combo)} to be ignored`
    );
  }

  // Explicit app modifier shortcuts still resolve
  assert.deepEqual(
    resolveKeyboardShortcut(keyEvent({ key: 'o', code: 'KeyO', metaKey: true }), defaultCtx),
    { type: 'open_input_hub' }
  );

  // Ctrl/Cmd+V must NOT be intercepted on keydown so the browser's native paste event fires
  assert.equal(
    resolveKeyboardShortcut(keyEvent({ key: 'v', code: 'KeyV', ctrlKey: true }), defaultCtx),
    null
  );
  assert.equal(
    resolveKeyboardShortcut(keyEvent({ key: 'v', code: 'KeyV', metaKey: true }), defaultCtx),
    null
  );
  assert.equal(
    resolveKeyboardShortcut(
      keyEvent({ key: 'V', code: 'KeyV', ctrlKey: true, shiftKey: true }),
      defaultCtx
    ),
    null
  );
});

test('shortcuts are ignored inside editable fields and during IME composition', () => {
  for (const tag of ['INPUT', 'TEXTAREA', 'SELECT']) {
    assert.equal(
      resolveKeyboardShortcut(keyEvent({ key: ' ', code: 'Space', targetTagName: tag }), defaultCtx),
      null
    );
    assert.equal(
      resolveKeyboardShortcut(
        keyEvent({ key: 'R', code: 'KeyR', shiftKey: true, targetTagName: tag }),
        defaultCtx
      ),
      null
    );
  }

  assert.equal(
    resolveKeyboardShortcut(keyEvent({ key: 'f', code: 'KeyF', isContentEditable: true }), defaultCtx),
    null
  );
  assert.equal(
    resolveKeyboardShortcut(keyEvent({ key: 'f', code: 'KeyF', isComposing: true }), defaultCtx),
    null
  );
});

test('single-key reader shortcuts do not fire while a modal or drawer is open', () => {
  const modalCtx: ShortcutContext = {
    isAnyModalOpen: true,
    isShortcutsModalOpen: false,
    canUndoRestart: true,
  };

  assert.equal(resolveKeyboardShortcut(keyEvent({ key: ' ', code: 'Space' }), modalCtx), null);
  assert.equal(
    resolveKeyboardShortcut(keyEvent({ key: 'R', code: 'KeyR', shiftKey: true }), modalCtx),
    null
  );
  assert.equal(resolveKeyboardShortcut(keyEvent({ key: 'f', code: 'KeyF' }), modalCtx), null);
  assert.equal(resolveKeyboardShortcut(keyEvent({ key: 'm', code: 'KeyM' }), modalCtx), null);

  // Escape always closes modals
  assert.deepEqual(
    resolveKeyboardShortcut(keyEvent({ key: 'Escape', code: 'Escape' }), modalCtx),
    { type: 'close_modals' }
  );

  // '?' toggles shortcuts modal closed when shortcuts modal is open
  assert.deepEqual(
    resolveKeyboardShortcut(keyEvent({ key: '?', code: 'Slash', shiftKey: true }), {
      ...modalCtx,
      isShortcutsModalOpen: true,
    }),
    { type: 'toggle_shortcuts' }
  );
});

test('global paste handles non-text targets and skips editable text fields', () => {
  // Non-text elements should be handled by global paste
  assert.equal(shouldHandleGlobalPaste({ tagName: 'BODY' }), true);
  assert.equal(shouldHandleGlobalPaste({ tagName: 'DIV' }), true);
  assert.equal(shouldHandleGlobalPaste({ tagName: 'BUTTON' }), true);
  assert.equal(shouldHandleGlobalPaste({ tagName: 'INPUT', type: 'range' }), true);
  assert.equal(shouldHandleGlobalPaste({ tagName: 'INPUT', type: 'checkbox' }), true);
  assert.equal(shouldHandleGlobalPaste({ tagName: 'INPUT', type: 'button' }), true);
  assert.equal(shouldHandleGlobalPaste(null), true);

  // Text-entry elements should handle native paste themselves
  assert.equal(shouldHandleGlobalPaste({ tagName: 'TEXTAREA' }), false);
  assert.equal(shouldHandleGlobalPaste({ tagName: 'INPUT', type: 'text' }), false);
  assert.equal(shouldHandleGlobalPaste({ tagName: 'INPUT', type: 'url' }), false);
  assert.equal(shouldHandleGlobalPaste({ tagName: 'INPUT', type: 'search' }), false);
  assert.equal(shouldHandleGlobalPaste({ tagName: 'INPUT' }), false);
  assert.equal(shouldHandleGlobalPaste({ tagName: 'DIV', isContentEditable: true }), false);
  assert.equal(
    shouldHandleGlobalPaste({
      tagName: 'SPAN',
      closest: (sel: string) => (sel === '[contenteditable="true"]' ? {} : null),
    }),
    false
  );
  assert.equal(
    isEditableTextTarget({
      parentElement: { tagName: 'DIV', isContentEditable: true },
    }),
    true
  );
});

test('Space skips global play toggle when focus is on a button or interactive control', () => {
  // Non-interactive background still toggles playback on Space
  assert.deepEqual(
    resolveKeyboardShortcut(keyEvent({ key: ' ', code: 'Space', targetTagName: 'BODY' }), defaultCtx),
    { type: 'toggle_play' }
  );
  assert.deepEqual(
    resolveKeyboardShortcut(keyEvent({ key: ' ', code: 'Space', targetTagName: 'DIV' }), defaultCtx),
    { type: 'toggle_play' }
  );

  // Native interactive controls must not be hijacked by global Space
  for (const tag of ['BUTTON', 'SUMMARY', 'A', 'INPUT', 'SELECT', 'TEXTAREA']) {
    assert.equal(
      resolveKeyboardShortcut(keyEvent({ key: ' ', code: 'Space', targetTagName: tag }), defaultCtx),
      null,
      `Expected Space to be skipped on <${tag.toLowerCase()}>`
    );
  }

  // ARIA interactive widget roles must not be hijacked by global Space
  for (const role of ['button', 'switch', 'checkbox', 'slider', 'tab', 'option', 'radio', 'menuitem']) {
    assert.equal(
      resolveKeyboardShortcut(
        keyEvent({ key: ' ', code: 'Space', targetTagName: 'DIV', targetRole: role }),
        defaultCtx
      ),
      null,
      `Expected Space to be skipped on role="${role}"`
    );
  }

  // Non-Space shortcuts (e.g. F, ArrowLeft) still work when a button happens to have focus
  assert.deepEqual(
    resolveKeyboardShortcut(keyEvent({ key: 'f', code: 'KeyF', targetTagName: 'BUTTON' }), defaultCtx),
    { type: 'toggle_fullscreen' }
  );

  // Already-handled events (defaultPrevented) are never double-handled globally
  assert.equal(
    resolveKeyboardShortcut(
      keyEvent({ key: ' ', code: 'Space', targetTagName: 'DIV', defaultPrevented: true }),
      defaultCtx
    ),
    null
  );
});

test('isInteractiveControlTarget & extractShortcutKeyEvent detect buttons, controls, and nested children', () => {
  assert.equal(isInteractiveControlTarget({ tagName: 'BODY' }), false);
  assert.equal(isInteractiveControlTarget({ tagName: 'DIV' }), false);
  assert.equal(isInteractiveControlTarget({ tagName: 'A', hasAttribute: () => false }), false);
  assert.equal(isInteractiveControlTarget({ tagName: 'A', hasAttribute: (a) => a === 'href' }), true);
  assert.equal(isInteractiveControlTarget({ tagName: 'BUTTON' }), true);
  assert.equal(isInteractiveControlTarget({ tagName: 'SUMMARY' }), true);
  assert.equal(
    isInteractiveControlTarget({ tagName: 'DIV', getAttribute: (a) => (a === 'role' ? 'button' : null) }),
    true
  );
  assert.equal(
    isInteractiveControlTarget({
      tagName: 'SPAN',
      closest: (sel: string) => (sel.includes('button') ? {} : null),
    }),
    true
  );

  // End-to-end extractShortcutKeyEvent -> resolveKeyboardShortcut for a focused button
  const buttonEvent = {
    key: ' ',
    code: 'Space',
    ctrlKey: false,
    metaKey: false,
    altKey: false,
    shiftKey: false,
    repeat: false,
    isComposing: false,
    defaultPrevented: false,
    target: {
      tagName: 'BUTTON',
      isContentEditable: false,
      getAttribute: () => null,
      closest: () => null,
    },
  } as unknown as KeyboardEvent;

  assert.equal(resolveKeyboardShortcut(extractShortcutKeyEvent(buttonEvent), defaultCtx), null);

  // Even when a synthetic Space event targets BODY, focused document.activeElement button skips toggle_play
  const prevDoc = (globalThis as any).document;
  try {
    (globalThis as any).document = {
      activeElement: {
        tagName: 'BUTTON',
        isContentEditable: false,
        getAttribute: () => null,
        closest: () => null,
      },
    };
    const bodyEvent = {
      ...buttonEvent,
      target: {
        tagName: 'BODY',
        isContentEditable: false,
        getAttribute: () => null,
        closest: () => null,
      },
    } as unknown as KeyboardEvent;
    assert.equal(resolveKeyboardShortcut(extractShortcutKeyEvent(bodyEvent), defaultCtx), null);
  } finally {
    if (prevDoc === undefined) {
      delete (globalThis as any).document;
    } else {
      (globalThis as any).document = prevDoc;
    }
  }
});


