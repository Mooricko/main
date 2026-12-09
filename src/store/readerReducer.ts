import {
  ReaderSettings,
  ReaderViewMode,
  SavedDocument,
  DocumentMetadata,
  DocumentStructure,
  DocumentNavigationState,
} from '../types';
import { SAMPLE_TEXTS } from '../data/sampleTexts';
import {
  THEME_CONFIGS,
  HIGHLIGHT_COLORS,
  FONT_CONFIGS,
  resolveLetterSpacingPreset,
  resolveLetterSpacingEm,
} from '../utils/themeStyles';
import { safeStorage } from '../utils/safeStorage';
import { DOCUMENT_STORAGE_KEYS } from '../services/document/migration';
import { AutoPauseReason } from '../hooks/useSmartAutoPause';

export type SidebarTabId = 'overview' | 'input';
export type ExtensionHubTabId = 'shortcuts' | 'simulator' | 'install' | 'files';

export interface ToastNotification {
  id: number;
  message: string;
  variant?: 'default' | 'error';
  actionLabel?: string;
  actionTitle?: string;
  onAction?: () => void;
}

export const READER_STORAGE_KEYS = {
  SETTINGS: DOCUMENT_STORAGE_KEYS.SETTINGS,
  VIEW_MODE: DOCUMENT_STORAGE_KEYS.VIEW_MODE,
  CURRENT_TEXT: DOCUMENT_STORAGE_KEYS.CURRENT_TEXT,
  CURRENT_TITLE: DOCUMENT_STORAGE_KEYS.CURRENT_TITLE,
  SAVED_DOCS: DOCUMENT_STORAGE_KEYS.SAVED_DOCS,
  CURRENT_INDEX: DOCUMENT_STORAGE_KEYS.CURRENT_INDEX,
  ACTIVE_DOC_ID: DOCUMENT_STORAGE_KEYS.ACTIVE_DOC_ID,
  MIGRATION_V2_DONE: DOCUMENT_STORAGE_KEYS.MIGRATION_V2_DONE,
} as const;

export const DEFAULT_READER_SETTINGS: ReaderSettings = {
  wpm: 320,
  chunkSize: 1,
  highlightColor: 'red',
  highlightStyle: 'middle-two',
  theme: 'midnight',
  fontFamily: 'lexend',
  fontSize: 54,
  flowFontSize: 22,
  lineHeight: 1.8,
  letterSpacing: 0.02,
  letterSpacingPreset: 'comfortable',
  focusParagraphBlur: false,
  smartPunctuationPause: true,
  metronomeSound: false,
  metronomeVolume: 0.3,
  showReticleGuides: true,
  showContextWords: false,
  opticalCenterLock: true,
  speechNarration: false,
  speechVoiceURI: '',
  speechPitch: 1.0,
  speechVolume: 1.0,
  speechRateMultiplier: 1.0,
  farsiTtsEngine: 'piper',
  farsiTtsSpeed: 1.0,
  farsiTtsPitch: 1.0,
  doNotDisturb: false,
  showHeatmapProgress: true,
  smartAutoPause: true,
  smartPace: true,
  warmupMode: false,
  warmupStartWpm: 180,
  driftAnimation: false,
  driftIntensity: 'moderate',
  fadingZoomEntrance: true,
};

export interface ReaderStoreState {
  // Preferences
  settings: ReaderSettings;
  viewMode: ReaderViewMode;

  // Document & history
  currentTitle: string;
  savedDocs: SavedDocument[];
  activeDocId: string;
  documentRevision: number;
  activeMetadata: DocumentMetadata | null;
  activeStructure: DocumentStructure | null;
  navigationState: DocumentNavigationState;

  // Playback & reading session
  currentIndex: number;
  isPlaying: boolean;
  isAutoPaused: boolean;
  autoPauseReason: AutoPauseReason | null;
  sessionWordsRead: number;
  canUndoRestart: boolean;
  isFullscreen: boolean;

  // UI overlays & modals
  isSidebarOpen: boolean;
  sidebarActiveTab: SidebarTabId;
  isSettingsOpen: boolean;
  isExtensionHubOpen: boolean;
  extensionHubInitialTab: ExtensionHubTabId;
  isTimerModalOpen: boolean;
  isStatsModalOpen: boolean;
  isMilestoneModalOpen: boolean;
  toastNotification: ToastNotification | null;
}

export type ReaderAction =
  | { type: 'UPDATE_SETTINGS'; updater: Partial<ReaderSettings> }
  | { type: 'RESET_SETTINGS' }
  | { type: 'SET_VIEW_MODE'; viewMode: ReaderViewMode }
  | { type: 'TOGGLE_VIEW_MODE' }
  | { type: 'SET_CURRENT_TITLE'; title: string }
  | {
      type: 'SET_SAVED_DOCS';
      docs: SavedDocument[] | ((prev: SavedDocument[]) => SavedDocument[]);
    }
  | { type: 'SET_ACTIVE_DOC_ID'; docId: string }
  | { type: 'BUMP_DOCUMENT_REVISION' }
  | {
      type: 'SET_ACTIVE_META_AND_STRUCTURE';
      metadata: DocumentMetadata | null;
      structure: DocumentStructure | null;
      preserveIfMatchingDocId?: string;
    }
  | {
      type: 'SET_NAVIGATION_STATE';
      navigationState:
        | DocumentNavigationState
        | ((prev: DocumentNavigationState) => DocumentNavigationState);
    }
  | { type: 'SET_CURRENT_INDEX'; index: number }
  | { type: 'SET_IS_PLAYING'; isPlaying: boolean }
  | {
      type: 'SET_AUTO_PAUSE';
      isAutoPaused: boolean;
      reason: AutoPauseReason | null;
    }
  | { type: 'SET_SESSION_WORDS_READ'; count: number }
  | { type: 'INCREMENT_SESSION_WORDS_READ' }
  | { type: 'SET_CAN_UNDO_RESTART'; canUndo: boolean }
  | { type: 'SET_IS_FULLSCREEN'; isFullscreen: boolean }
  | { type: 'SET_SIDEBAR_OPEN'; open: boolean; tab?: SidebarTabId }
  | { type: 'SET_SIDEBAR_TAB'; tab: SidebarTabId }
  | { type: 'TOGGLE_SIDEBAR_OVERVIEW' }
  | { type: 'SET_SETTINGS_OPEN'; open: boolean }
  | { type: 'SET_EXTENSION_HUB_OPEN'; open: boolean; tab?: ExtensionHubTabId }
  | { type: 'TOGGLE_EXTENSION_HUB_SHORTCUTS' }
  | { type: 'SET_TIMER_MODAL_OPEN'; open: boolean }
  | { type: 'TOGGLE_TIMER_MODAL' }
  | { type: 'SET_STATS_MODAL_OPEN'; open: boolean }
  | { type: 'TOGGLE_STATS_MODAL' }
  | { type: 'SET_MILESTONE_MODAL_OPEN'; open: boolean }
  | { type: 'CLOSE_ALL_MODALS' }
  | { type: 'OPEN_INPUT_HUB_AND_CLOSE_MODALS' }
  | { type: 'SET_TOAST'; toast: ToastNotification | null }
  | { type: 'CLEAR_TOAST_BY_ID'; id: number }
  | { type: 'BEGIN_APPLY_DOCUMENT'; docId: string; title: string };

export function sanitizeStoredSettings(raw: unknown): ReaderSettings {
  if (!raw || typeof raw !== 'object') {
    return DEFAULT_READER_SETTINGS;
  }
  const merged = { ...DEFAULT_READER_SETTINGS, ...(raw as Partial<ReaderSettings>) };
  if (!THEME_CONFIGS[merged.theme as keyof typeof THEME_CONFIGS]) {
    merged.theme = DEFAULT_READER_SETTINGS.theme;
  }
  if (!HIGHLIGHT_COLORS[merged.highlightColor as keyof typeof HIGHLIGHT_COLORS]) {
    merged.highlightColor = DEFAULT_READER_SETTINGS.highlightColor;
  }
  if (!FONT_CONFIGS[merged.fontFamily as keyof typeof FONT_CONFIGS]) {
    merged.fontFamily = DEFAULT_READER_SETTINGS.fontFamily;
  }
  if (typeof merged.wpm !== 'number' || isNaN(merged.wpm) || merged.wpm < 50) {
    merged.wpm = DEFAULT_READER_SETTINGS.wpm;
  }
  if (typeof merged.fontSize !== 'number' || isNaN(merged.fontSize) || merged.fontSize < 16) {
    merged.fontSize = DEFAULT_READER_SETTINGS.fontSize;
  }
  if (
    typeof merged.flowFontSize !== 'number' ||
    isNaN(merged.flowFontSize) ||
    merged.flowFontSize < 12
  ) {
    merged.flowFontSize = DEFAULT_READER_SETTINGS.flowFontSize;
  }
  if (![1, 3, 5].includes(Number(merged.chunkSize))) {
    merged.chunkSize = 1;
  } else {
    merged.chunkSize = Number(merged.chunkSize) as 1 | 3 | 5;
  }
  if (typeof merged.doNotDisturb !== 'boolean') merged.doNotDisturb = false;
  if (typeof merged.showHeatmapProgress !== 'boolean') merged.showHeatmapProgress = true;
  if (typeof merged.smartAutoPause !== 'boolean') merged.smartAutoPause = true;
  if (typeof merged.smartPace !== 'boolean') merged.smartPace = true;
  if (typeof merged.warmupMode !== 'boolean') merged.warmupMode = false;
  if (
    typeof merged.warmupStartWpm !== 'number' ||
    isNaN(merged.warmupStartWpm) ||
    merged.warmupStartWpm < 50
  ) {
    merged.warmupStartWpm = 180;
  }
  if (typeof merged.driftAnimation !== 'boolean') merged.driftAnimation = false;
  if (!['subtle', 'moderate', 'dynamic'].includes(merged.driftIntensity as string)) {
    merged.driftIntensity = 'moderate';
  }
  if (typeof merged.fadingZoomEntrance !== 'boolean') merged.fadingZoomEntrance = true;
  merged.letterSpacingPreset = resolveLetterSpacingPreset(merged);
  merged.letterSpacing = resolveLetterSpacingEm(merged);
  return merged;
}

export function mergeReaderSettings(
  prev: ReaderSettings,
  updater: Partial<ReaderSettings>
): ReaderSettings {
  const next = { ...prev, ...updater };
  if (updater.letterSpacingPreset !== undefined && updater.letterSpacing === undefined) {
    next.letterSpacing = resolveLetterSpacingEm({
      letterSpacingPreset: updater.letterSpacingPreset,
    });
  } else if (updater.letterSpacing !== undefined && updater.letterSpacingPreset === undefined) {
    next.letterSpacingPreset = resolveLetterSpacingPreset({
      letterSpacing: updater.letterSpacing,
    });
  }
  return next;
}

export function createInitialReaderState(): ReaderStoreState {
  let settings = DEFAULT_READER_SETTINGS;
  try {
    const saved = safeStorage.getItem(READER_STORAGE_KEYS.SETTINGS);
    if (saved) {
      settings = sanitizeStoredSettings(JSON.parse(saved));
    }
  } catch {
    // Ignore parse errors
  }

  let currentTitle = SAMPLE_TEXTS[0].title;
  try {
    const saved = safeStorage.getItem(READER_STORAGE_KEYS.CURRENT_TITLE);
    if (saved && typeof saved === 'string' && saved.trim()) {
      currentTitle = saved;
    }
  } catch {
    // Ignore
  }

  let savedDocs: SavedDocument[] = SAMPLE_TEXTS;
  try {
    const saved = safeStorage.getItem(READER_STORAGE_KEYS.SAVED_DOCS);
    if (saved) {
      const parsed = JSON.parse(saved);
      if (Array.isArray(parsed) && parsed.length > 0) {
        savedDocs = parsed;
      }
    }
  } catch {
    // Ignore
  }

  let activeDocId = SAMPLE_TEXTS[0].id;
  try {
    const saved = safeStorage.getItem(READER_STORAGE_KEYS.ACTIVE_DOC_ID);
    if (saved) {
      activeDocId = saved;
    }
  } catch {
    // Ignore
  }

  let currentIndex = 0;
  try {
    const saved = safeStorage.getItem(READER_STORAGE_KEYS.CURRENT_INDEX);
    if (saved) {
      const parsedIdx = parseInt(saved, 10);
      if (!isNaN(parsedIdx) && isFinite(parsedIdx)) {
        currentIndex = Math.max(0, parsedIdx);
      }
    }
  } catch {
    // Ignore
  }

  let viewMode: ReaderViewMode = 'rsvp';
  try {
    const saved = safeStorage.getItem(READER_STORAGE_KEYS.VIEW_MODE);
    if (saved === 'rsvp' || saved === 'flow') {
      viewMode = saved;
    }
  } catch {
    // Ignore
  }

  return {
    settings,
    viewMode,
    currentTitle,
    savedDocs,
    activeDocId,
    documentRevision: 0,
    activeMetadata: null,
    activeStructure: null,
    navigationState: {
      documentId: activeDocId,
      position: { kind: 'word', wordIndex: currentIndex },
      viewMode,
    },
    currentIndex,
    isPlaying: false,
    isAutoPaused: false,
    autoPauseReason: null,
    sessionWordsRead: 0,
    canUndoRestart: false,
    isFullscreen: false,
    isSidebarOpen: false,
    sidebarActiveTab: 'overview',
    isSettingsOpen: false,
    isExtensionHubOpen: false,
    extensionHubInitialTab: 'shortcuts',
    isTimerModalOpen: false,
    isStatsModalOpen: false,
    isMilestoneModalOpen: false,
    toastNotification: null,
  };
}

export function selectIsAnyModalOpen(state: ReaderStoreState): boolean {
  return (
    state.isSidebarOpen ||
    state.isSettingsOpen ||
    state.isExtensionHubOpen ||
    state.isTimerModalOpen ||
    state.isMilestoneModalOpen ||
    state.isStatsModalOpen
  );
}

export function readerReducer(
  state: ReaderStoreState,
  action: ReaderAction
): ReaderStoreState {
  switch (action.type) {
    case 'UPDATE_SETTINGS':
      return {
        ...state,
        settings: mergeReaderSettings(state.settings, action.updater),
      };

    case 'RESET_SETTINGS':
      return {
        ...state,
        settings: DEFAULT_READER_SETTINGS,
      };

    case 'SET_VIEW_MODE':
      return {
        ...state,
        viewMode: action.viewMode,
      };

    case 'TOGGLE_VIEW_MODE':
      return {
        ...state,
        viewMode: state.viewMode === 'rsvp' ? 'flow' : 'rsvp',
      };

    case 'SET_CURRENT_TITLE':
      return {
        ...state,
        currentTitle: action.title,
      };

    case 'SET_SAVED_DOCS': {
      const nextDocs =
        typeof action.docs === 'function' ? action.docs(state.savedDocs) : action.docs;
      return {
        ...state,
        savedDocs: nextDocs,
      };
    }

    case 'SET_ACTIVE_DOC_ID':
      return {
        ...state,
        activeDocId: action.docId,
      };

    case 'BUMP_DOCUMENT_REVISION':
      return {
        ...state,
        documentRevision: state.documentRevision + 1,
      };

    case 'SET_ACTIVE_META_AND_STRUCTURE': {
      if (action.metadata) {
        return {
          ...state,
          activeMetadata: action.metadata,
          activeStructure: action.structure,
        };
      }
      if (action.preserveIfMatchingDocId) {
        const keepId = action.preserveIfMatchingDocId;
        return {
          ...state,
          activeMetadata:
            state.activeMetadata && state.activeMetadata.id === keepId
              ? state.activeMetadata
              : null,
          activeStructure:
            state.activeStructure && state.activeStructure.documentId === keepId
              ? state.activeStructure
              : null,
        };
      }
      return {
        ...state,
        activeMetadata: null,
        activeStructure: null,
      };
    }

    case 'SET_NAVIGATION_STATE': {
      const nextNav =
        typeof action.navigationState === 'function'
          ? action.navigationState(state.navigationState)
          : action.navigationState;
      return {
        ...state,
        navigationState: nextNav,
      };
    }

    case 'SET_CURRENT_INDEX':
      return {
        ...state,
        currentIndex: action.index,
      };

    case 'SET_IS_PLAYING':
      return {
        ...state,
        isPlaying: action.isPlaying,
      };

    case 'SET_AUTO_PAUSE':
      return {
        ...state,
        isAutoPaused: action.isAutoPaused,
        autoPauseReason: action.reason,
      };

    case 'SET_SESSION_WORDS_READ':
      return {
        ...state,
        sessionWordsRead: action.count,
      };

    case 'INCREMENT_SESSION_WORDS_READ':
      return {
        ...state,
        sessionWordsRead: state.sessionWordsRead + 1,
      };

    case 'SET_CAN_UNDO_RESTART':
      return {
        ...state,
        canUndoRestart: action.canUndo,
      };

    case 'SET_IS_FULLSCREEN':
      return {
        ...state,
        isFullscreen: action.isFullscreen,
      };

    case 'SET_SIDEBAR_OPEN':
      return {
        ...state,
        isSidebarOpen: action.open,
        sidebarActiveTab: action.tab ?? state.sidebarActiveTab,
      };

    case 'SET_SIDEBAR_TAB':
      return {
        ...state,
        sidebarActiveTab: action.tab,
      };

    case 'TOGGLE_SIDEBAR_OVERVIEW':
      return {
        ...state,
        sidebarActiveTab: 'overview',
        isSidebarOpen: !state.isSidebarOpen,
      };

    case 'SET_SETTINGS_OPEN':
      return {
        ...state,
        isSettingsOpen: action.open,
      };

    case 'SET_EXTENSION_HUB_OPEN':
      return {
        ...state,
        isExtensionHubOpen: action.open,
        extensionHubInitialTab: action.tab ?? state.extensionHubInitialTab,
      };

    case 'TOGGLE_EXTENSION_HUB_SHORTCUTS':
      return {
        ...state,
        extensionHubInitialTab: 'shortcuts',
        isExtensionHubOpen: !state.isExtensionHubOpen,
      };

    case 'SET_TIMER_MODAL_OPEN':
      return {
        ...state,
        isTimerModalOpen: action.open,
      };

    case 'TOGGLE_TIMER_MODAL':
      return {
        ...state,
        isTimerModalOpen: !state.isTimerModalOpen,
      };

    case 'SET_STATS_MODAL_OPEN':
      return {
        ...state,
        isStatsModalOpen: action.open,
      };

    case 'TOGGLE_STATS_MODAL':
      return {
        ...state,
        isStatsModalOpen: !state.isStatsModalOpen,
      };

    case 'SET_MILESTONE_MODAL_OPEN':
      return {
        ...state,
        isMilestoneModalOpen: action.open,
      };

    case 'CLOSE_ALL_MODALS':
      return {
        ...state,
        isSidebarOpen: false,
        isSettingsOpen: false,
        isExtensionHubOpen: false,
        isTimerModalOpen: false,
        isMilestoneModalOpen: false,
        isStatsModalOpen: false,
      };

    case 'OPEN_INPUT_HUB_AND_CLOSE_MODALS':
      return {
        ...state,
        isSettingsOpen: false,
        isExtensionHubOpen: false,
        isTimerModalOpen: false,
        isMilestoneModalOpen: false,
        isStatsModalOpen: false,
        sidebarActiveTab: 'input',
        isSidebarOpen: true,
      };

    case 'SET_TOAST':
      return {
        ...state,
        toastNotification: action.toast,
      };

    case 'CLEAR_TOAST_BY_ID':
      return state.toastNotification?.id === action.id
        ? { ...state, toastNotification: null }
        : state;

    case 'BEGIN_APPLY_DOCUMENT':
      return {
        ...state,
        currentTitle: action.title,
        activeDocId: action.docId,
        currentIndex: 0,
        isPlaying: false,
        sessionWordsRead: 0,
      };

    default:
      return state;
  }
}
