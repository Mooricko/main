import React, {
  createContext,
  useContext,
  useReducer,
  useEffect,
  useCallback,
  useRef,
  useMemo,
} from 'react';
import { ReaderSettings } from '../types';
import { safeStorage } from '../utils/safeStorage';
import {
  readerReducer,
  createInitialReaderState,
  selectIsAnyModalOpen,
  DEFAULT_READER_SETTINGS,
  READER_STORAGE_KEYS,
  ReaderStoreState,
  ReaderAction,
} from './readerReducer';

export interface ShowToastOptions {
  variant?: 'default' | 'error';
  actionLabel?: string;
  actionTitle?: string;
  onAction?: () => void;
  durationMs?: number;
  bypassDnd?: boolean;
}

export type ShowToastFn = (msg: string, options?: ShowToastOptions) => void;

export interface ReaderStoreContextValue {
  state: ReaderStoreState;
  dispatch: React.Dispatch<ReaderAction>;
  isAnyModalOpen: boolean;
  updateSettings: (updater: Partial<ReaderSettings>) => void;
  resetDefaults: () => void;
  showToast: ShowToastFn;
  setIsTimerSetForDnd: (isSet: boolean) => void;
}

const ReaderStoreContext = createContext<ReaderStoreContextValue | null>(null);

export const ReaderStoreProvider: React.FC<{ children: React.ReactNode }> = ({ children }) => {
  const [state, dispatch] = useReducer(readerReducer, undefined, createInitialReaderState);

  const toastTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const toastIdRef = useRef(0);
  const isTimerSetRef = useRef(false);

  const setIsTimerSetForDnd = useCallback((isSet: boolean) => {
    isTimerSetRef.current = isSet;
  }, []);

  // Synchronize viewMode to localStorage
  useEffect(() => {
    try {
      safeStorage.setItem(READER_STORAGE_KEYS.VIEW_MODE, state.viewMode);
    } catch {
      // Ignore
    }
  }, [state.viewMode]);

  // Synchronize settings to localStorage on change
  useEffect(() => {
    try {
      safeStorage.setItem(READER_STORAGE_KEYS.SETTINGS, JSON.stringify(state.settings));
    } catch {
      // Ignore
    }
  }, [state.settings]);

  // Sync navigation state when activeDocId, currentIndex, or viewMode changes
  useEffect(() => {
    dispatch({
      type: 'SET_NAVIGATION_STATE',
      navigationState: (prev) => ({
        ...prev,
        documentId: state.activeDocId,
        position: { kind: 'word', wordIndex: state.currentIndex },
        viewMode: state.viewMode,
      }),
    });
  }, [state.activeDocId, state.currentIndex, state.viewMode]);

  // Clear pending toast timer on unmount
  useEffect(() => {
    return () => {
      if (toastTimeoutRef.current) {
        clearTimeout(toastTimeoutRef.current);
      }
    };
  }, []);

  const updateSettings = useCallback((updater: Partial<ReaderSettings>) => {
    dispatch({ type: 'UPDATE_SETTINGS', updater });
  }, []);

  const resetDefaults = useCallback(() => {
    dispatch({ type: 'RESET_SETTINGS' });
    try {
      safeStorage.setItem(READER_STORAGE_KEYS.SETTINGS, JSON.stringify(DEFAULT_READER_SETTINGS));
    } catch {
      // Ignore
    }
  }, []);

  // Show Toast with Do Not Disturb enforcement (bypassable for errors and Undo prompts)
  const showToast = useCallback<ShowToastFn>(
    (msg, options) => {
      const variant = options?.variant ?? 'default';
      if (
        !options?.bypassDnd &&
        variant !== 'error' &&
        isTimerSetRef.current &&
        state.settings.doNotDisturb
      ) {
        return;
      }
      if (toastTimeoutRef.current) {
        clearTimeout(toastTimeoutRef.current);
        toastTimeoutRef.current = null;
      }
      const id = ++toastIdRef.current;
      dispatch({
        type: 'SET_TOAST',
        toast: {
          id,
          message: msg,
          variant,
          actionLabel: options?.actionLabel,
          actionTitle: options?.actionTitle,
          onAction: options?.onAction,
        },
      });
      toastTimeoutRef.current = setTimeout(() => {
        dispatch({ type: 'CLEAR_TOAST_BY_ID', id });
        toastTimeoutRef.current = null;
      }, options?.durationMs ?? (variant === 'error' ? 6000 : 4000));
    },
    [state.settings.doNotDisturb]
  );

  const isAnyModalOpen = selectIsAnyModalOpen(state);

  const value = useMemo<ReaderStoreContextValue>(
    () => ({
      state,
      dispatch,
      isAnyModalOpen,
      updateSettings,
      resetDefaults,
      showToast,
      setIsTimerSetForDnd,
    }),
    [state, isAnyModalOpen, updateSettings, resetDefaults, showToast, setIsTimerSetForDnd]
  );

  return <ReaderStoreContext.Provider value={value}>{children}</ReaderStoreContext.Provider>;
};

export function useReaderStore(): ReaderStoreContextValue {
  const ctx = useContext(ReaderStoreContext);
  if (!ctx) {
    throw new Error('useReaderStore must be used within a ReaderStoreProvider');
  }
  return ctx;
}
