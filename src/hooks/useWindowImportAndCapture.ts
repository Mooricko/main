import { useState, useEffect, useRef, useCallback } from 'react';
import {
  isChromeExtensionEnvironment,
  getStoredCapturedText,
  clearStoredCapturedText,
} from '../utils/extensionBridge';
import {
  hasDragDataFromOutside,
  extractLinkFromDataTransfer,
} from '../services/import/detectInput';
import { extractClipboardContent } from '../services/import/extractText';
import { shouldHandleGlobalPaste } from '../utils/keyboardShortcuts';
import { useReaderStore } from '../store/ReaderStoreContext';

export interface UseWindowImportAndCaptureOptions {
  onApplyCapturedText: (text: string, title?: string) => Promise<boolean>;
}

export interface WindowImportAndCaptureState {
  isWindowDragging: boolean;
  pendingDroppedFile: File | null;
  pendingDroppedUrl: string | null;
  pendingDroppedText: string | null;
  clearWindowDrag: () => void;
  clearDroppedFile: () => void;
  clearDroppedUrl: () => void;
  clearDroppedText: () => void;
}

/**
 * Coordinates external input entry points into the reader:
 * 1. Window-level Drag & Drop (files, links, text) with watchdog cleanup
 * 2. Global Ctrl/Cmd+V clipboard paste outside editable text fields
 * 3. Chrome Extension captured text (storage polling + runtime.onMessage listener)
 */
export function useWindowImportAndCapture({
  onApplyCapturedText,
}: UseWindowImportAndCaptureOptions): WindowImportAndCaptureState {
  const { dispatch, showToast } = useReaderStore();

  const [isWindowDragging, setIsWindowDragging] = useState(false);
  const [pendingDroppedFile, setPendingDroppedFile] = useState<File | null>(null);
  const [pendingDroppedUrl, setPendingDroppedUrl] = useState<string | null>(null);
  const [pendingDroppedText, setPendingDroppedText] = useState<string | null>(null);
  const dragWatchdogRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearWindowDrag = useCallback(() => {
    if (dragWatchdogRef.current) {
      clearTimeout(dragWatchdogRef.current);
      dragWatchdogRef.current = null;
    }
    setIsWindowDragging(false);
  }, []);

  // 1. Window-level Drag & Drop
  useEffect(() => {
    const scheduleWatchdog = () => {
      if (dragWatchdogRef.current) {
        clearTimeout(dragWatchdogRef.current);
      }
      dragWatchdogRef.current = setTimeout(() => {
        setIsWindowDragging(false);
      }, 250);
    };

    const handleDragEnter = (e: DragEvent) => {
      if (!hasDragDataFromOutside(e.dataTransfer)) return;
      e.preventDefault();
      setIsWindowDragging(true);
      dispatch({ type: 'SET_SIDEBAR_OPEN', open: true, tab: 'input' });
      scheduleWatchdog();
    };

    const handleDragOver = (e: DragEvent) => {
      if (!hasDragDataFromOutside(e.dataTransfer)) return;
      e.preventDefault();
      if (e.dataTransfer) {
        e.dataTransfer.dropEffect = 'copy';
      }
      setIsWindowDragging(true);
      dispatch({ type: 'SET_SIDEBAR_OPEN', open: true, tab: 'input' });
      scheduleWatchdog();
    };

    const handleDragLeave = (e: DragEvent) => {
      e.preventDefault();
      const related = e.relatedTarget as Node | null;
      const leftViewport =
        !related ||
        !document.documentElement.contains(related) ||
        e.clientX <= 0 ||
        e.clientY <= 0 ||
        e.clientX >= window.innerWidth ||
        e.clientY >= window.innerHeight;

      if (leftViewport) {
        clearWindowDrag();
      }
    };

    const handleDrop = (e: DragEvent) => {
      e.preventDefault();
      clearWindowDrag();
      dispatch({ type: 'SET_SIDEBAR_OPEN', open: true, tab: 'input' });

      const targetEl = e.target as HTMLElement | null;
      const droppedInsideDropZone = Boolean(targetEl?.closest?.('#universal-dropzone'));

      if (!droppedInsideDropZone && e.dataTransfer) {
        const files = e.dataTransfer.files;
        if (files && files.length > 0) {
          const file = files[0];
          setPendingDroppedFile(file);
          showToast(`📄 Loaded file "${file.name}" into Universal Input Hub`);
          return;
        }

        const link = extractLinkFromDataTransfer(e.dataTransfer);
        if (link) {
          setPendingDroppedUrl(link);
          showToast(`🔗 Loaded link into Universal Input Hub`);
          return;
        }

        const text = e.dataTransfer.getData('text/plain');
        if (text && text.trim()) {
          setPendingDroppedText(text.trim());
          showToast(`📝 Loaded text into Universal Input Hub`);
          return;
        }
      }
    };

    const handleDragEndOrCancel = () => {
      clearWindowDrag();
    };

    window.addEventListener('dragenter', handleDragEnter, { capture: true });
    window.addEventListener('dragover', handleDragOver, { capture: true });
    window.addEventListener('dragleave', handleDragLeave, { capture: true });
    window.addEventListener('drop', handleDrop, { capture: true });
    window.addEventListener('dragend', handleDragEndOrCancel, { capture: true });
    window.addEventListener('mousemove', handleDragEndOrCancel, { capture: true, passive: true });
    window.addEventListener('mousedown', handleDragEndOrCancel, { capture: true, passive: true });
    window.addEventListener('keydown', handleDragEndOrCancel, { capture: true, passive: true });
    window.addEventListener('blur', handleDragEndOrCancel);

    return () => {
      clearWindowDrag();
      window.removeEventListener('dragenter', handleDragEnter, { capture: true });
      window.removeEventListener('dragover', handleDragOver, { capture: true });
      window.removeEventListener('dragleave', handleDragLeave, { capture: true });
      window.removeEventListener('drop', handleDrop, { capture: true });
      window.removeEventListener('dragend', handleDragEndOrCancel, { capture: true });
      window.removeEventListener('mousemove', handleDragEndOrCancel, { capture: true });
      window.removeEventListener('mousedown', handleDragEndOrCancel, { capture: true });
      window.removeEventListener('keydown', handleDragEndOrCancel, { capture: true });
      window.removeEventListener('blur', handleDragEndOrCancel);
    };
  }, [clearWindowDrag, dispatch, showToast]);

  // 2. Global Paste Handler (outside text fields)
  useEffect(() => {
    const handleGlobalPaste = (e: ClipboardEvent) => {
      if (!shouldHandleGlobalPaste(e.target)) {
        return;
      }

      const clipboardData = e.clipboardData;
      if (!clipboardData) return;

      const html = clipboardData.getData('text/html') || '';
      const plain = clipboardData.getData('text/plain') || '';
      const extracted = extractClipboardContent(html, plain);
      const textToUse =
        extracted && extracted.trim()
          ? extracted.trim()
          : plain && plain.trim()
            ? plain.trim()
            : '';

      if (textToUse) {
        e.preventDefault();
        dispatch({ type: 'OPEN_INPUT_HUB_AND_CLOSE_MODALS' });
        setPendingDroppedText(textToUse);
        showToast('📋 Loaded clipboard text into Universal Input Hub');
        return;
      }

      const pastedFile =
        clipboardData.files && clipboardData.files.length > 0 ? clipboardData.files[0] : null;
      if (pastedFile) {
        e.preventDefault();
        dispatch({ type: 'OPEN_INPUT_HUB_AND_CLOSE_MODALS' });
        setPendingDroppedFile(pastedFile);
        showToast(`📄 Loaded ${pastedFile.name} into Universal Input Hub`);
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [dispatch, showToast]);

  // 3. Chrome Extension captured text (storage check + live message listener)
  useEffect(() => {
    let isMounted = true;

    const checkCapturedText = async (): Promise<boolean> => {
      try {
        const stored = await getStoredCapturedText();
        if (stored && stored.text && stored.text.trim()) {
          if (!isMounted) return true;
          const saved = await onApplyCapturedText(stored.text, stored.title || 'Web Selection');
          if (saved) {
            showToast(`⚡ Loaded highlighted text from ${stored.title || 'webpage'}`);
          }
          await clearStoredCapturedText();
          return true;
        }
      } catch (err) {
        console.warn('Error checking captured text:', err);
      }
      return false;
    };

    let timer1: ReturnType<typeof setTimeout> | null = null;
    let timer2: ReturnType<typeof setTimeout> | null = null;

    checkCapturedText().then((found) => {
      if (!found && isMounted) {
        timer1 = setTimeout(checkCapturedText, 150);
        timer2 = setTimeout(checkCapturedText, 500);
      }
    });

    let messageListener: ((message: any) => void) | null = null;
    try {
      if (
        isChromeExtensionEnvironment() &&
        typeof chrome !== 'undefined' &&
        chrome?.runtime?.onMessage
      ) {
        messageListener = (message: any) => {
          if (message && message.action === 'NEW_CAPTURED_TEXT' && message.text) {
            onApplyCapturedText(message.text, message.title || 'Web Selection').then((saved) => {
              if (saved) {
                showToast(`⚡ Captured highlighted text: "${message.title || 'Web Selection'}"`);
              }
            });
          }
        };

        chrome.runtime.onMessage.addListener(messageListener);
      }
    } catch (err) {
      console.warn('Could not attach extension message listener:', err);
    }

    return () => {
      isMounted = false;
      if (timer1) clearTimeout(timer1);
      if (timer2) clearTimeout(timer2);
      try {
        if (
          messageListener &&
          isChromeExtensionEnvironment() &&
          typeof chrome !== 'undefined' &&
          chrome?.runtime?.onMessage
        ) {
          chrome.runtime.onMessage.removeListener(messageListener);
        }
      } catch {
        // ignore
      }
    };
  }, [onApplyCapturedText, showToast]);

  const clearDroppedFile = useCallback(() => setPendingDroppedFile(null), []);
  const clearDroppedUrl = useCallback(() => setPendingDroppedUrl(null), []);
  const clearDroppedText = useCallback(() => setPendingDroppedText(null), []);

  return {
    isWindowDragging,
    pendingDroppedFile,
    pendingDroppedUrl,
    pendingDroppedText,
    clearWindowDrag,
    clearDroppedFile,
    clearDroppedUrl,
    clearDroppedText,
  };
}
