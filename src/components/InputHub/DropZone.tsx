import React, { useState, useRef, useEffect, useCallback } from 'react';
import { Upload, FileText, AlertCircle } from 'lucide-react';
import {
  getTheme,
  getHighlightThemeTokens,
  getSemanticChipClass,
} from '../../utils/themeStyles';
import { HighlightColor, ThemeId } from '../../types';
import { extractLinkFromDataTransfer } from '../../services/import/detectInput';
import { createFilePickerFocusController, type FilePickerFocusController } from './filePickerFocus';

interface DropZoneProps {
  onFileSelect: (file: File) => void;
  onUrlSelect?: (url: string) => void;
  highlightColor: HighlightColor;
  themeId?: ThemeId;
  disabled?: boolean;
}

const ACCEPTED_EXTENSIONS = ['.txt', '.md', '.markdown', '.pdf'];

export const DropZone: React.FC<DropZoneProps> = ({
  onFileSelect,
  onUrlSelect,
  highlightColor,
  themeId = 'midnight',
  disabled = false,
}) => {
  const [isDragOver, setIsDragOver] = useState(false);
  const [dragError, setDragError] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const chooseButtonRef = useRef<HTMLButtonElement>(null);
  const pickerFocusControllerRef = useRef<FilePickerFocusController | null>(null);
  const dragWatchdogRef = useRef<NodeJS.Timeout | null>(null);
  const theme = getTheme(themeId);
  const highlightTokens = getHighlightThemeTokens(highlightColor, themeId);

  const restoreChooseButtonFocus = useCallback(() => {
    const button = chooseButtonRef.current;
    if (button && button.isConnected && !button.disabled) {
      button.focus();
    }
  }, []);

  useEffect(() => {
    const controller = createFilePickerFocusController({
      restoreFocus: restoreChooseButtonFocus,
    });
    pickerFocusControllerRef.current = controller;

    const inputEl = fileInputRef.current;
    const handleNativeCancel = () => {
      controller.handlePickerCancel();
    };
    const handleWindowFocus = () => {
      controller.handleWindowFocus();
    };

    inputEl?.addEventListener('cancel', handleNativeCancel);
    window.addEventListener('focus', handleWindowFocus);

    return () => {
      inputEl?.removeEventListener('cancel', handleNativeCancel);
      window.removeEventListener('focus', handleWindowFocus);
      controller.dispose();
    };
  }, [restoreChooseButtonFocus]);

  const openFilePicker = useCallback(() => {
    if (disabled) return;
    pickerFocusControllerRef.current?.markPickerOpened();
    fileInputRef.current?.click();
  }, [disabled]);

  const handleChooseButtonClick = (e: React.MouseEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    openFilePicker();
  };

  const clearDragOver = useCallback(() => {
    if (dragWatchdogRef.current) {
      clearTimeout(dragWatchdogRef.current);
      dragWatchdogRef.current = null;
    }
    setIsDragOver(false);
  }, []);

  useEffect(() => {
    if (!isDragOver) return;

    const handleGlobalEnd = () => {
      clearDragOver();
    };

    window.addEventListener('drop', handleGlobalEnd, { capture: true });
    window.addEventListener('dragend', handleGlobalEnd, { capture: true });
    window.addEventListener('mousemove', handleGlobalEnd, { capture: true });
    window.addEventListener('blur', handleGlobalEnd);

    return () => {
      window.removeEventListener('drop', handleGlobalEnd, { capture: true });
      window.removeEventListener('dragend', handleGlobalEnd, { capture: true });
      window.removeEventListener('mousemove', handleGlobalEnd, { capture: true });
      window.removeEventListener('blur', handleGlobalEnd);
    };
  }, [isDragOver, clearDragOver]);

  useEffect(() => {
    return () => {
      if (dragWatchdogRef.current) {
        clearTimeout(dragWatchdogRef.current);
      }
    };
  }, []);

  const scheduleWatchdog = () => {
    if (dragWatchdogRef.current) {
      clearTimeout(dragWatchdogRef.current);
    }
    dragWatchdogRef.current = setTimeout(() => {
      setIsDragOver(false);
    }, 200);
  };

  const handleDragEnter = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (disabled) return;
    setIsDragOver(true);
    scheduleWatchdog();
  };

  const handleDragOver = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (disabled) return;
    if (!isDragOver) {
      setIsDragOver(true);
    }
    scheduleWatchdog();
  };

  const handleDragLeave = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    if (!e.currentTarget.contains(e.relatedTarget as Node)) {
      clearDragOver();
      setDragError(null);
    }
  };

  const validateFile = (file: File): boolean => {
    const ext = '.' + (file.name.split('.').pop() || '').toLowerCase();
    const isAccepted = ACCEPTED_EXTENSIONS.includes(ext) || file.type === 'application/pdf' || file.type.startsWith('text/');
    
    if (!isAccepted) {
      setDragError(`Unsupported file "${file.name}". Please drop TXT, Markdown, or PDF files.`);
      return false;
    }
    setDragError(null);
    return true;
  };

  const handleDrop = (e: React.DragEvent<HTMLDivElement>) => {
    e.preventDefault();
    clearDragOver();
    if (disabled) return;

    const files = e.dataTransfer.files;
    if (files && files.length > 0) {
      const file = files[0];
      if (validateFile(file)) {
        onFileSelect(file);
      }
      return;
    }

    // Handle dropped web link or URL
    const url = extractLinkFromDataTransfer(e.dataTransfer);
    if (url && onUrlSelect) {
      onUrlSelect(url);
      return;
    }
  };

  const handleInputChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    pickerFocusControllerRef.current?.handleFileChange(Boolean(file));
    if (file) {
      if (validateFile(file)) {
        onFileSelect(file);
      }
    }
    // Reset input so same file can be selected again
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
    }
  };

  return (
    <div className="w-full">
      <div
        id="universal-dropzone"
        onDragEnter={handleDragEnter}
        onDragOver={handleDragOver}
        onDragLeave={handleDragLeave}
        onDrop={handleDrop}
        onClick={openFilePicker}
        className={`group relative flex flex-col items-center justify-center p-4 sm:p-5 rounded-xl border-2 border-dashed transition-all duration-200 cursor-pointer text-center ${
          isDragOver
            ? `scale-[1.01] shadow-lg ${highlightTokens.badgeClass}`
            : `${theme.borderClass} ${theme.inputBg} hover:${theme.accentSurface}`
        } ${disabled ? 'opacity-50 cursor-not-allowed pointer-events-none' : ''}`}
      >
        <input
          ref={fileInputRef}
          type="file"
          accept=".txt,.md,.markdown,.pdf,text/plain,text/markdown,application/pdf"
          onChange={handleInputChange}
          tabIndex={-1}
          aria-hidden="true"
          className="hidden"
          disabled={disabled}
        />

        <div className="flex flex-col sm:flex-row items-center justify-center gap-3 w-full">
          <div
            aria-hidden="true"
            className={`pointer-events-none w-10 h-10 rounded-xl flex items-center justify-center shrink-0 transition-transform duration-200 group-hover:scale-105 border ${
              isDragOver
                ? 'bg-red-600 text-white border-red-600 animate-bounce'
                : `${theme.accentSurface} ${theme.textPrimary} ${theme.borderClass}`
            }`}
          >
            {isDragOver ? <FileText className="w-5 h-5" /> : <Upload className="w-5 h-5" />}
          </div>

          <div className="pointer-events-none sm:text-left min-w-0">
            <p className={`text-xs sm:text-sm font-semibold ${theme.textPrimary}`}>
              {isDragOver ? 'Release to import' : 'Drop a file or link here'}
            </p>
            <p id="dropzone-accepted-formats" className={`text-[11px] ${theme.textMuted}`}>
              TXT, Markdown, PDF, or web URL
            </p>
          </div>

          <button
            id="dropzone-choose-file-btn"
            ref={chooseButtonRef}
            type="button"
            disabled={disabled}
            aria-describedby="dropzone-accepted-formats"
            onClick={handleChooseButtonClick}
            className={`sm:ml-auto inline-flex items-center justify-center gap-1.5 rounded-xl border px-3.5 py-2 text-xs font-semibold transition-all cursor-pointer shrink-0 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-2 ${
              theme.isLight
                ? 'focus-visible:ring-slate-900 focus-visible:ring-offset-white'
                : 'focus-visible:ring-white/80 focus-visible:ring-offset-slate-900'
            } hover:brightness-95 active:scale-[0.98] disabled:opacity-50 disabled:cursor-not-allowed ${highlightTokens.badgeClass}`}
          >
            <Upload className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
            <span>Choose file</span>
          </button>
        </div>
      </div>

      {dragError && (
        <div className={`mt-2.5 flex items-center gap-2 p-2.5 rounded-xl border text-xs animate-in fade-in duration-150 ${getSemanticChipClass('red', theme.isLight)}`}>
          <AlertCircle className="w-4 h-4 shrink-0" />
          <span>{dragError}</span>
        </div>
      )}
    </div>
  );
};

