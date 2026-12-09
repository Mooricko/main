export interface ShortcutKeyEventLike {
  key: string;
  code: string;
  ctrlKey: boolean;
  metaKey: boolean;
  altKey: boolean;
  shiftKey: boolean;
  repeat?: boolean;
  isComposing?: boolean;
  defaultPrevented?: boolean;
  targetTagName?: string;
  targetRole?: string;
  isContentEditable?: boolean;
  isInteractiveControl?: boolean;
}

export interface ShortcutContext {
  isAnyModalOpen: boolean;
  isShortcutsModalOpen: boolean;
  canUndoRestart: boolean;
}

export type ShortcutAction =
  | { type: 'open_input_hub' }
  | { type: 'undo_restart' }
  | { type: 'font_decrease' }
  | { type: 'font_increase' }
  | { type: 'toggle_play' }
  | { type: 'seek_relative'; delta: number }
  | { type: 'wpm_delta'; delta: number }
  | { type: 'restart' }
  | { type: 'toggle_fullscreen' }
  | { type: 'toggle_view_mode' }
  | { type: 'toggle_metronome' }
  | { type: 'toggle_narration' }
  | { type: 'toggle_timer_modal' }
  | { type: 'toggle_stats_modal' }
  | { type: 'toggle_sidebar_overview' }
  | { type: 'toggle_theme' }
  | { type: 'toggle_shortcuts' }
  | { type: 'close_modals' };

const EDITABLE_TAGS = new Set(['INPUT', 'TEXTAREA', 'SELECT']);

const INTERACTIVE_CONTROL_TAGS = new Set([
  'BUTTON',
  'INPUT',
  'SELECT',
  'TEXTAREA',
  'OPTION',
  'SUMMARY',
  'DETAILS',
  'A',
]);

const INTERACTIVE_CONTROL_ROLES = new Set([
  'button',
  'checkbox',
  'combobox',
  'link',
  'listbox',
  'menu',
  'menubar',
  'menuitem',
  'menuitemcheckbox',
  'menuitemradio',
  'option',
  'radio',
  'radiogroup',
  'scrollbar',
  'searchbox',
  'slider',
  'spinbutton',
  'switch',
  'tab',
  'tablist',
  'textbox',
  'treeitem',
]);

const INTERACTIVE_CONTROL_SELECTOR = [
  'button',
  'input',
  'select',
  'textarea',
  'summary',
  'details',
  'label[for]',
  'a[href]',
  'audio[controls]',
  'video[controls]',
  '[role="button"]',
  '[role="checkbox"]',
  '[role="combobox"]',
  '[role="link"]',
  '[role="listbox"]',
  '[role="menu"]',
  '[role="menubar"]',
  '[role="menuitem"]',
  '[role="menuitemcheckbox"]',
  '[role="menuitemradio"]',
  '[role="option"]',
  '[role="radio"]',
  '[role="radiogroup"]',
  '[role="scrollbar"]',
  '[role="searchbox"]',
  '[role="slider"]',
  '[role="spinbutton"]',
  '[role="switch"]',
  '[role="tab"]',
  '[role="tablist"]',
  '[role="textbox"]',
  '[role="treeitem"]',
].join(', ');

export interface InteractiveTargetLike {
  tagName?: string;
  href?: string;
  role?: string | null;
  isContentEditable?: boolean;
  getAttribute?: (name: string) => string | null;
  hasAttribute?: (name: string) => boolean;
  closest?: (selector: string) => unknown;
  parentElement?: InteractiveTargetLike | null;
}

/**
 * Returns true if the event target (or an ancestor) is a native button/control
 * or ARIA interactive widget that should handle Space natively rather than
 * triggering the global play/pause shortcut.
 */
export function isInteractiveControlTarget(
  target: InteractiveTargetLike | EventTarget | null
): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as InteractiveTargetLike;

  // Handle Text nodes inside an interactive element
  if (!el.tagName && el.parentElement) {
    return isInteractiveControlTarget(el.parentElement);
  }

  if (el.isContentEditable) return true;

  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'A') {
    const hasHref =
      typeof el.hasAttribute === 'function' ? el.hasAttribute('href') : Boolean(el.href);
    if (hasHref) return true;
  } else if (tag === 'LABEL') {
    const hasFor = typeof el.hasAttribute === 'function' ? el.hasAttribute('for') : false;
    if (hasFor) return true;
  } else if (INTERACTIVE_CONTROL_TAGS.has(tag)) {
    return true;
  }

  const roleAttr =
    typeof el.getAttribute === 'function' ? el.getAttribute('role') : el.role ?? null;
  if (roleAttr && INTERACTIVE_CONTROL_ROLES.has(roleAttr.trim().toLowerCase())) {
    return true;
  }

  if (typeof el.closest === 'function') {
    if (el.closest(INTERACTIVE_CONTROL_SELECTOR) || el.closest('[contenteditable="true"]')) {
      return true;
    }
  }

  return false;
}

/**
 * Resolves a keyboard event into a reader shortcut action while enforcing:
 * - No interception when typing in form fields, contenteditable elements, or IME composition
 * - No interception when a focused control already handled the event (defaultPrevented)
 * - No global Space play/pause interception when focus is on a button or interactive control
 * - No single-key shortcut firing when Ctrl/Cmd/Alt browser modifiers are held
 * - No background reader single-key shortcuts while modals/drawers are open
 * - Destructive Restart requires Shift + R (plain R never restarts the document)
 * - Ctrl/Cmd + Z undoes a recent restart when an undo snapshot is available
 */
export function resolveKeyboardShortcut(
  e: ShortcutKeyEventLike,
  ctx: ShortcutContext
): ShortcutAction | null {
  if (e.isComposing || e.defaultPrevented) return null;

  const tag = (e.targetTagName || '').toUpperCase();
  if (EDITABLE_TAGS.has(tag) || e.isContentEditable) {
    return null;
  }

  // Always allow Escape to close modals/drawers
  if (e.code === 'Escape' || e.key === 'Escape') {
    return { type: 'close_modals' };
  }

  // Explicit Ctrl/Cmd modifier shortcuts (never with Alt)
  if ((e.ctrlKey || e.metaKey) && !e.altKey) {
    const lower = e.key.toLowerCase();
    if (lower === 'o' && !e.shiftKey) {
      return { type: 'open_input_hub' };
    }
    if (lower === 'z' && !e.shiftKey && ctx.canUndoRestart) {
      return { type: 'undo_restart' };
    }
    // Never intercept native browser shortcuts (Ctrl/Cmd+V paste, Ctrl/Cmd+R, Ctrl/Cmd+F,
    // Ctrl/Cmd+S, Ctrl/Cmd+T, etc.) or let them fall through to single-key reader shortcuts.
    return null;
  }

  // Never intercept Alt-modified browser/OS navigation shortcuts (e.g., Alt+ArrowLeft)
  if (e.altKey) {
    return null;
  }

  // When a modal or drawer is open, block background reader shortcuts
  // (allow '?' / '/' only to close an already-open shortcuts dialog).
  if (ctx.isAnyModalOpen) {
    if (ctx.isShortcutsModalOpen && !e.repeat && (e.key === '?' || e.key === '/')) {
      return { type: 'toggle_shortcuts' };
    }
    return null;
  }

  // Font size adjustments (- / + / =)
  if (e.key === '-' || e.code === 'Minus' || e.code === 'NumpadSubtract') {
    return { type: 'font_decrease' };
  }
  if (e.key === '+' || e.key === '=' || e.code === 'NumpadAdd' || (e.shiftKey && e.code === 'Equal')) {
    return { type: 'font_increase' };
  }

  // Playback & navigation
  if (e.code === 'Space' || e.key === ' ' || e.key === 'Spacebar') {
    const role = (e.targetRole || '').trim().toLowerCase();
    if (
      e.repeat ||
      e.isInteractiveControl ||
      INTERACTIVE_CONTROL_TAGS.has(tag) ||
      INTERACTIVE_CONTROL_ROLES.has(role)
    ) {
      return null;
    }
    return { type: 'toggle_play' };
  }
  if (e.code === 'ArrowLeft') {
    return { type: 'seek_relative', delta: e.shiftKey ? -1 : -10 };
  }
  if (e.code === 'ArrowRight') {
    return { type: 'seek_relative', delta: e.shiftKey ? 1 : 10 };
  }
  if (e.code === 'ArrowUp') {
    return { type: 'wpm_delta', delta: 25 };
  }
  if (e.code === 'ArrowDown') {
    return { type: 'wpm_delta', delta: -25 };
  }

  // Destructive Restart requires explicit Shift + R (plain R or CapsLock R will NOT restart)
  if (e.shiftKey && (e.code === 'KeyR' || e.key === 'R' || e.key === 'r')) {
    if (e.repeat) return null;
    return { type: 'restart' };
  }

  // Shortcuts help (? requires Shift on US keyboards, / does not)
  if (e.key === '?' || e.key === '/') {
    if (e.repeat) return null;
    return { type: 'toggle_shortcuts' };
  }

  // Non-destructive single-key toggles (require no Shift so Shift+letter doesn't misfire)
  if (e.shiftKey || e.repeat) {
    return null;
  }

  const lowerKey = e.key.toLowerCase();
  switch (lowerKey) {
    case 'f':
      return { type: 'toggle_fullscreen' };
    case 'm':
      return { type: 'toggle_view_mode' };
    case 's':
      return { type: 'toggle_metronome' };
    case 'v':
      return { type: 'toggle_narration' };
    case 't':
      return { type: 'toggle_timer_modal' };
    case 'a':
      return { type: 'toggle_stats_modal' };
    case 'o':
      return { type: 'toggle_sidebar_overview' };
    case 'd':
      return { type: 'toggle_theme' };
    default:
      return null;
  }
}

export function extractShortcutKeyEvent(e: KeyboardEvent): ShortcutKeyEventLike {
  const activeElement =
    typeof document !== 'undefined'
      ? (document.activeElement as HTMLElement | null)
      : null;
  const rawTarget = e.target as (HTMLElement & { parentElement?: HTMLElement | null }) | null;
  const target =
    rawTarget && (typeof rawTarget.tagName === 'string' || rawTarget.parentElement)
      ? rawTarget
      : activeElement;

  const isContentEditable = Boolean(
    target &&
      (target.isContentEditable ||
        (typeof target.closest === 'function' && target.closest('[contenteditable="true"]')))
  );

  const targetRole =
    target && typeof target.getAttribute === 'function'
      ? target.getAttribute('role') || undefined
      : undefined;

  return {
    key: e.key,
    code: e.code,
    ctrlKey: e.ctrlKey,
    metaKey: e.metaKey,
    altKey: e.altKey,
    shiftKey: e.shiftKey,
    repeat: e.repeat,
    isComposing: e.isComposing,
    defaultPrevented: e.defaultPrevented,
    targetTagName: target?.tagName,
    targetRole,
    isContentEditable,
    isInteractiveControl:
      isInteractiveControlTarget(target) || isInteractiveControlTarget(activeElement),
  };
}

export interface PasteTargetLike {
  tagName?: string;
  type?: string;
  isContentEditable?: boolean;
  closest?: (selector: string) => unknown;
  parentElement?: PasteTargetLike | null;
}

const NON_TEXT_INPUT_TYPES = new Set([
  'button',
  'checkbox',
  'color',
  'file',
  'hidden',
  'image',
  'radio',
  'range',
  'reset',
  'submit',
]);

/**
 * Returns true if the event target is a text-entry control (text input, textarea,
 * or contenteditable element) that should handle native clipboard paste itself.
 */
export function isEditableTextTarget(target: PasteTargetLike | EventTarget | null): boolean {
  if (!target || typeof target !== 'object') return false;
  const el = target as PasteTargetLike;

  // Handle Text nodes inside a contenteditable host
  if (!el.tagName && el.parentElement) {
    return isEditableTextTarget(el.parentElement);
  }

  if (el.isContentEditable) return true;
  if (typeof el.closest === 'function' && el.closest('[contenteditable="true"]')) {
    return true;
  }

  const tag = (el.tagName || '').toUpperCase();
  if (tag === 'TEXTAREA') return true;
  if (tag === 'INPUT') {
    const inputType = (el.type || 'text').toLowerCase();
    return !NON_TEXT_INPUT_TYPES.has(inputType);
  }

  return false;
}

/**
 * Returns true when a global window `paste` event occurred outside a text field
 * so the reader can capture clipboard content into the Universal Input Hub.
 */
export function shouldHandleGlobalPaste(target: PasteTargetLike | EventTarget | null): boolean {
  return !isEditableTextTarget(target);
}

