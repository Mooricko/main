import React, { useState, useEffect, useRef, useMemo, useDeferredValue } from 'react';
import { 
  Clipboard, 
  FileText, 
  ArrowRight, 
  Check, 
  Upload,
  Link2,
  BookOpen
} from 'lucide-react';
import { ReaderSettings, ReaderDocument, SavedDocument, ImportState } from '../../types';
import { DropZone } from './DropZone';
import { UrlInput } from './UrlInput';
import { ImportStatus } from './ImportStatus';
import { processUniversalInput, extractClipboardContent } from '../../services/import/extractText';
import {
  isThirdPartyProxyConsentError,
  type ThirdPartyProxyId,
} from '../../services/import/extractUrl';
import { isUrlString, isMarkdownString } from '../../services/import/detectInput';
import { calculateTextStats, isRtlText } from '../../utils/textParser';
import { classifyDocumentScale } from '../../utils/performanceDiagnostics';
import { HIGHLIGHT_COLORS } from '../../utils/themeStyles';
import { workerProcessingService } from '../../services/worker/workerProcessingService';
import { SAMPLE_TEXTS } from '../../data/sampleTexts';

interface InputHubProps {
  currentText: string;
  currentTitle: string;
  onImportDocument: (doc: ReaderDocument) => void;
  onSelectSample?: (sample: SavedDocument) => void;
  onOpenSamples?: () => void;
  savedDocuments?: SavedDocument[];
  onDeleteDocument?: (id: string) => void;
  settings: ReaderSettings;
  onClose?: () => void;
  onOpenExtensionHub?: () => void;
  initialDroppedFile?: File | null;
  onClearDroppedFile?: () => void;
  initialDroppedUrl?: string | null;
  onClearDroppedUrl?: () => void;
  initialDroppedText?: string | null;
  onClearDroppedText?: () => void;
  isDraggingOver?: boolean;
}

export const InputHub: React.FC<InputHubProps> = ({
  currentText,
  onImportDocument,
  onSelectSample,
  onOpenSamples,
  settings,
  onClose,
  initialDroppedFile,
  onClearDroppedFile,
  initialDroppedUrl,
  onClearDroppedUrl,
  initialDroppedText,
  onClearDroppedText,
  isDraggingOver = false,
}) => {
  const [pastedText, setPastedText] = useState(currentText);
  // New imports always start with an empty optional title so they never inherit
  // the currently open sample or previous document's title.
  const [docTitle, setDocTitle] = useState('');
  const [importState, setImportState] = useState<ImportState>({ stage: 'idle' });
  const [lastAttemptedFile, setLastAttemptedFile] = useState<File | null>(null);
  const [lastAttemptedUrl, setLastAttemptedUrl] = useState<string | null>(null);
  const [urlInputValue, setUrlInputValue] = useState('');
  const [copySuccess, setCopySuccess] = useState(false);

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const currentImportIdRef = useRef<string | null>(null);

  // Clean up any ongoing worker tasks when InputHub unmounts
  useEffect(() => {
    return () => {
      if (currentImportIdRef.current) {
        workerProcessingService.cancelDocument(currentImportIdRef.current);
      }
    };
  }, []);

  const highlight = HIGHLIGHT_COLORS[settings.highlightColor] || HIGHLIGHT_COLORS.red;

  // React 18 useDeferredValue ensures typing inside the textarea remains 60fps responsive
  // even for 100,000+ character documents, avoiding synchronous blocking stats calculations.
  const deferredPastedText = useDeferredValue(pastedText);

  const { isDetectedUrl, isDetectedMarkdown, stats, isRtl, docScale } = useMemo(() => {
    if (!deferredPastedText) {
      return {
        isDetectedUrl: false,
        isDetectedMarkdown: false,
        stats: calculateTextStats('', settings.wpm),
        isRtl: false,
        docScale: 'normal' as const,
      };
    }

    const isUrl = isUrlString(deferredPastedText);
    const isMd = !isUrl && isMarkdownString(deferredPastedText);
    const textStats = calculateTextStats(deferredPastedText, settings.wpm);
    const rtl = isRtlText(deferredPastedText);
    const scale = classifyDocumentScale(textStats.charCount, textStats.wordCount);

    return {
      isDetectedUrl: isUrl,
      isDetectedMarkdown: isMd,
      stats: textStats,
      isRtl: rtl,
      docScale: scale,
    };
  }, [deferredPastedText, settings.wpm]);

  // Keyboard shortcuts handler for Input Hub
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      // Ctrl/Cmd + Enter -> Start reading
      if ((e.ctrlKey || e.metaKey) && e.key === 'Enter') {
        e.preventDefault();
        handleStartReading();
      }
      // Ctrl/Cmd + O -> Trigger file picker
      if ((e.ctrlKey || e.metaKey) && (e.key === 'o' || e.key === 'O')) {
        e.preventDefault();
        const dropzone = document.getElementById('universal-dropzone');
        dropzone?.click();
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [pastedText, docTitle, isDetectedUrl]);

  // Unified import processor with Web Worker chunked processing and cancellation
  const handleProcessInput = async (
    input: File | Blob | string,
    forcedType?: any,
    fileName?: string,
    approvedProxy?: ThirdPartyProxyId
  ) => {
    const importTxId = `import-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`;
    currentImportIdRef.current = importTxId;

    setImportState({ stage: 'detecting', message: 'Analyzing reading material...' });

    try {
      // 1. Reading & extraction phase
      const explicitTitle = docTitle.trim() || undefined;
      const doc = await processUniversalInput(input, {
        forcedType,
        fileName,
        title: explicitTitle,
        approvedProxy,
        onProgress: (percent, message) => {
          if (currentImportIdRef.current !== importTxId) return;
          let stage: any = 'extracting';
          if (percent < 25) stage = 'reading';
          else if (percent >= 85) stage = 'indexing';
          setImportState({
            stage,
            progress: percent,
            message,
          });
        },
      });

      // Cancellation check
      if (currentImportIdRef.current !== importTxId) {
        return;
      }

      // 2. Off-thread Web Worker document chunked processing (tokenization, RTL detection, highlighting calculation)
      setImportState({
        stage: 'processing',
        message: 'Processing document...',
        progress: 0,
      });

      workerProcessingService.setActiveDocument(doc.id);

      await workerProcessingService.processDocument({
        documentId: doc.id,
        text: doc.content,
        highlightStyle: settings.highlightStyle,
        direction: doc.direction,
        onProgress: (p) => {
          if (currentImportIdRef.current !== importTxId) return;
          setImportState({
            stage: 'processing',
            message: `Processing document... (${p.completedChunks}/${p.totalChunks} chunks)`,
            progress: p.percent,
          });
        },
      });

      // Cancellation check
      if (currentImportIdRef.current !== importTxId) {
        return;
      }

      // 3. Preparing reader phase
      setImportState({
        stage: 'preparing',
        message: 'Preparing reader...',
        progress: 100,
      });

      // 4. Ready state
      setImportState({
        stage: 'ready',
        message: `Ready — ${doc.metadata?.wordCount || 'Multiple'} words`,
        document: doc,
      });

      // Brief delay so user sees the success state, then activate reader
      setTimeout(() => {
        if (currentImportIdRef.current === importTxId) {
          onImportDocument(doc);
          setPastedText('');
          setDocTitle('');
          setUrlInputValue('');
          onClose?.();
        }
      }, 350);
    } catch (err: any) {
      if (currentImportIdRef.current !== importTxId) return;
      console.error('Import failure:', err);
      if (isThirdPartyProxyConsentError(err)) {
        setLastAttemptedUrl(err.url);
        setImportState({
          stage: 'error',
          error: err.reason,
          detectedType: 'url',
          sourceUrl: err.url,
          requiresProxyConsent: true,
        });
        return;
      }
      const isUrl = typeof input === 'string' && isUrlString(input);
      setImportState({
        stage: 'error',
        error: err?.message || "Couldn't finish preparing this document.",
        detectedType: typeof input === 'string' ? (isUrl ? 'url' : 'text') : (input as File).name?.endsWith('.pdf') ? 'pdf' : 'text',
        sourceUrl: isUrl ? (input as string) : undefined,
        requiresProxyConsent: false,
      });
    }
  };

  // DropZone file dropped/selected
  const handleFileSelect = (file: File) => {
    setLastAttemptedFile(file);
    setLastAttemptedUrl(null);
    handleProcessInput(file, undefined, file.name);
  };

  // Automatically process file dropped on the global window drag overlay
  useEffect(() => {
    if (initialDroppedFile) {
      const fileToProcess = initialDroppedFile;
      onClearDroppedFile?.();
      handleFileSelect(fileToProcess);
    }
  }, [initialDroppedFile]);

  // Automatically process URL dropped from outside the window
  useEffect(() => {
    if (initialDroppedUrl) {
      const urlToProcess = initialDroppedUrl;
      onClearDroppedUrl?.();
      setUrlInputValue(urlToProcess);
      handleImportUrl(urlToProcess);
    }
  }, [initialDroppedUrl]);

  // Automatically populate raw text or markdown dropped from outside
  useEffect(() => {
    if (initialDroppedText) {
      const textToProcess = initialDroppedText;
      onClearDroppedText?.();
      if (isUrlString(textToProcess)) {
        setUrlInputValue(textToProcess);
        handleImportUrl(textToProcess);
      } else {
        setPastedText(textToProcess);
        setTimeout(() => textareaRef.current?.focus(), 0);
      }
    }
  }, [initialDroppedText]);

  // URL submitted from URL input or detected
  const handleImportUrl = (
    url: string,
    preloadedDoc?: ReaderDocument,
    approvedProxy?: ThirdPartyProxyId
  ) => {
    setLastAttemptedUrl(url);
    setLastAttemptedFile(null);

    // If already preloaded from quick preview, import instantly without re-fetching
    if (preloadedDoc) {
      const explicitTitle = docTitle.trim();
      const docToImport = explicitTitle
        ? { ...preloadedDoc, title: explicitTitle }
        : preloadedDoc;

      setImportState({
        stage: 'ready',
        message: `Ready — ${docToImport.metadata?.wordCount || 'Multiple'} words`,
        document: docToImport,
      });

      setTimeout(() => {
        onImportDocument(docToImport);
        setPastedText('');
        setDocTitle('');
        setUrlInputValue('');
        onClose?.();
      }, 300);
      return;
    }

    handleProcessInput(url, 'url', undefined, approvedProxy);
  };

  // Direct paste button from system clipboard - supports raw Markdown & rich clipboard
  const handlePasteClipboard = async () => {
    try {
      let plainText = '';
      let htmlText = '';

      if (navigator.clipboard && navigator.clipboard.read) {
        try {
          const items = await navigator.clipboard.read();
          for (const item of items) {
            if (item.types.includes('text/html')) {
              const blob = await item.getType('text/html');
              htmlText = await blob.text();
            }
            if (item.types.includes('text/plain')) {
              const blob = await item.getType('text/plain');
              plainText = await blob.text();
            }
          }
        } catch {
          // Some browsers restrict clipboard.read(), fall back to readText()
        }
      }

      if (!plainText && navigator.clipboard && navigator.clipboard.readText) {
        plainText = await navigator.clipboard.readText();
      }

      const extracted = extractClipboardContent(htmlText, plainText);
      const textToUse = (extracted && extracted.trim()) ? extracted.trim() : (plainText && plainText.trim() ? plainText.trim() : '');

      if (textToUse) {
        if (isUrlString(textToUse)) {
          setUrlInputValue(textToUse);
          setCopySuccess(true);
          setTimeout(() => setCopySuccess(false), 2000);
        } else {
          setPastedText(textToUse);
          setCopySuccess(true);
          setTimeout(() => setCopySuccess(false), 2000);
        }
      }
    } catch {
      // Clipboard permission denied: focus the textarea
      textareaRef.current?.focus();
    }
  };

  // Convert rich clipboard to markdown or preserve pasted markdown cleanly in textarea
  const handleTextareaPaste = (e: React.ClipboardEvent<HTMLTextAreaElement>) => {
    const plain = e.clipboardData?.getData('text/plain') || '';
    const html = e.clipboardData?.getData('text/html') || '';

    // If plain text already has markdown syntax, allow native paste
    if (plain && isMarkdownString(plain)) {
      return;
    }

    // If plain text doesn't have markdown, but clipboard contains rich HTML structure (headings, quotes, lists, bold)
    if (html && (html.includes('<h1') || html.includes('<h2') || html.includes('<h3') || html.includes('<blockquote') || html.includes('<ul') || html.includes('<ol') || html.includes('<pre') || html.includes('<strong>') || html.includes('<b>'))) {
      const convertedMd = extractClipboardContent(html, plain);
      if (convertedMd && isMarkdownString(convertedMd)) {
        e.preventDefault();
        const textarea = e.currentTarget;
        const start = textarea.selectionStart;
        const end = textarea.selectionEnd;
        const current = pastedText;
        const next = current.substring(0, start) + convertedMd + current.substring(end);
        setPastedText(next);
        setTimeout(() => {
          textarea.selectionStart = textarea.selectionEnd = start + convertedMd.length;
        }, 0);
      }
    }
  };

  // Submit plain text / markdown currently in textarea
  const handleStartReading = () => {
    if (!pastedText.trim()) return;

    if (isDetectedUrl) {
      handleImportUrl(pastedText.trim());
      return;
    }

    handleProcessInput(pastedText, isDetectedMarkdown ? 'markdown' : 'text');
  };

  const isProcessing = ['detecting', 'reading', 'extracting', 'preparing'].includes(importState.stage);

  const handleQuickSampleSelect = (sample: SavedDocument) => {
    if (onSelectSample) {
      onSelectSample(sample);
      return;
    }
    const text = sample.text || '';
    const doc: ReaderDocument = {
      id: sample.id,
      sourceType: sample.sourceType || 'text',
      title: sample.title,
      content: text,
      direction: sample.direction || (isRtlText(text) ? 'rtl' : 'ltr'),
      metadata: {
        wordCount: sample.wordCount,
      },
    };
    onImportDocument(doc);
    onClose?.();
  };

  const quickSamples = SAMPLE_TEXTS.slice(0, 3);

  return (
    <div id="universal-text-input-hub" className="flex flex-col text-slate-200 space-y-5">
      {/* Status / Error Banner */}
      <ImportStatus
        state={importState}
        onRetry={() => {
          if (lastAttemptedFile) handleFileSelect(lastAttemptedFile);
          else if (lastAttemptedUrl) handleImportUrl(lastAttemptedUrl);
          else handleStartReading();
        }}
        onApproveProxy={(proxyId) => {
          const target = importState.sourceUrl || lastAttemptedUrl;
          if (target) {
            handleImportUrl(target, undefined, proxyId);
          }
        }}
        onPasteFallback={() => {
          setImportState({ stage: 'idle' });
          setTimeout(() => textareaRef.current?.focus(), 50);
        }}
        onChooseAnotherFile={() => {
          setImportState({ stage: 'idle' });
          document.getElementById('universal-dropzone')?.click();
        }}
        onDismiss={() => setImportState({ stage: 'idle' })}
      />

      {/* Active Drag-in Highlight Banner */}
      {isDraggingOver && (
        <div className="p-3.5 rounded-2xl bg-red-500/15 border-2 border-dashed border-red-500 text-red-200 text-xs font-semibold flex items-center justify-center gap-2.5 animate-pulse shadow-lg shadow-red-500/10">
          <Upload className="w-4 h-4 text-red-400 shrink-0" />
          <span>Drop a file or link anywhere to import</span>
        </div>
      )}

      {/* 1. Paste text */}
      <section aria-labelledby="input-hub-paste-heading" className="space-y-2">
        <div className="flex items-center justify-between gap-2">
          <label
            id="input-hub-paste-heading"
            htmlFor="universal-text-input"
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            <FileText className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>Paste text</span>
          </label>

          <button
            type="button"
            onClick={handlePasteClipboard}
            className="flex items-center gap-1.5 text-xs text-slate-400 hover:text-slate-200 transition-colors px-2 py-1 rounded-md hover:bg-slate-800 cursor-pointer"
          >
            {copySuccess ? (
              <>
                <Check className="w-3.5 h-3.5 text-emerald-400" />
                <span className="text-emerald-400">Pasted!</span>
              </>
            ) : (
              <>
                <Clipboard className="w-3.5 h-3.5" />
                <span>Paste clipboard</span>
              </>
            )}
          </button>
        </div>

        <input
          type="text"
          value={docTitle}
          onChange={(e) => setDocTitle(e.target.value)}
          placeholder="Document Title (Optional)"
          aria-label="Document Title (Optional)"
          className="w-full bg-transparent border-b border-slate-800 hover:border-slate-700 focus:border-red-500 text-xs font-medium text-slate-300 placeholder-slate-500 px-1 py-1 focus:outline-none transition-colors"
        />

        <textarea
          id="universal-text-input"
          ref={textareaRef}
          value={pastedText}
          onChange={(e) => setPastedText(e.target.value)}
          onPaste={handleTextareaPaste}
          dir={isRtl ? 'rtl' : 'ltr'}
          rows={4}
          disabled={isProcessing}
          placeholder="Paste articles, essays, notes, or Markdown here..."
          className={`w-full p-3.5 rounded-xl bg-slate-900/80 border border-slate-700/80 hover:border-slate-600 focus:border-red-500 text-xs sm:text-sm text-slate-200 placeholder-slate-500 focus:outline-none focus:ring-1 focus:ring-red-500/50 resize-y transition-all ${
            isRtl ? 'font-vazirmatn text-right leading-relaxed' : 'font-sans'
          }`}
        />

        <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
          <div className="flex flex-wrap items-center gap-2 text-xs text-slate-400 min-w-0">
            {isDetectedUrl ? (
              <button
                type="button"
                onClick={() => {
                  setUrlInputValue(pastedText.trim());
                  setPastedText('');
                }}
                className="px-2 py-0.5 rounded-full bg-blue-950/60 border border-blue-800/60 text-blue-400 hover:text-blue-300 hover:bg-blue-900/60 text-[11px] font-medium flex items-center gap-1 transition-colors cursor-pointer"
                title="Transfer to Import link"
              >
                <span>Web Article URL</span>
                <span className="underline ml-1">Show Preview</span>
              </button>
            ) : isDetectedMarkdown ? (
              <span className="px-2 py-0.5 rounded-full bg-purple-950/60 border border-purple-800/60 text-purple-400 text-[11px] font-medium">
                Markdown formatting
              </span>
            ) : isRtl ? (
              <span className="px-2 py-0.5 rounded-full bg-amber-950/60 border border-amber-800/60 text-amber-400 text-[11px] font-medium font-vazirmatn">
                راست‌چین (RTL)
              </span>
            ) : null}

            {docScale !== 'normal' && (
              <span className="px-2 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-800/60 text-emerald-400 text-[11px] font-medium">
                {docScale === 'extreme' ? 'Extreme Document' : docScale === 'very-large' ? 'Book-Length' : 'Large Document'}
              </span>
            )}

            {pastedText.trim() && !isDetectedUrl ? (
              <span>
                {stats.wordCount.toLocaleString()} words • ~{stats.estimatedMinutes}m at {settings.wpm} WPM
              </span>
            ) : (
              <span className="text-[11px] text-slate-500 hidden sm:inline">
                Press <kbd className="px-1 py-0.5 rounded bg-slate-800 text-slate-300 font-mono">⌘+Enter</kbd> to read
              </span>
            )}
          </div>

          <button
            id="start-reading-button"
            type="button"
            onClick={handleStartReading}
            disabled={!pastedText.trim() || isProcessing}
            style={{
              backgroundColor: pastedText.trim() && !isProcessing ? highlight.hex : undefined,
            }}
            className={`px-4 py-2 rounded-xl text-xs font-semibold flex items-center gap-1.5 transition-all shrink-0 ${
              pastedText.trim() && !isProcessing
                ? 'text-white shadow-lg shadow-red-500/20 hover:opacity-95 active:scale-95 cursor-pointer'
                : 'bg-slate-800 text-slate-500 cursor-not-allowed'
            }`}
          >
            <span>{isDetectedUrl ? 'Import Link & Read' : 'Start Reading'}</span>
            <ArrowRight className="w-3.5 h-3.5" />
          </button>
        </div>
      </section>

      {/* 2. Open file */}
      <section aria-labelledby="input-hub-file-heading" className="space-y-2 pt-4 border-t border-slate-800/80">
        <div className="flex items-center justify-between gap-2">
          <h3
            id="input-hub-file-heading"
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            <Upload className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>Open file</span>
          </h3>
          <span className="text-[11px] font-mono text-slate-500 uppercase">TXT · MD · PDF</span>
        </div>

        <DropZone
          onFileSelect={handleFileSelect}
          onUrlSelect={handleImportUrl}
          highlightColor={settings.highlightColor}
          disabled={isProcessing}
        />
      </section>

      {/* 3. Import link */}
      <section aria-labelledby="input-hub-link-heading" className="space-y-2 pt-4 border-t border-slate-800/80">
        <label
          id="input-hub-link-heading"
          htmlFor="url-import-input"
          className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300"
        >
          <Link2 className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
          <span>Import link</span>
        </label>

        <UrlInput
          onImportUrl={handleImportUrl}
          isLoading={isProcessing}
          highlightColor={settings.highlightColor}
          disabled={isProcessing}
          wpm={settings.wpm}
          externalUrl={urlInputValue}
          onUrlChange={setUrlInputValue}
        />
      </section>

      {/* 4. Try a sample */}
      <section aria-labelledby="input-hub-samples-heading" className="space-y-2 pt-4 border-t border-slate-800/80">
        <div className="flex items-center justify-between gap-2">
          <h3
            id="input-hub-samples-heading"
            className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wider text-slate-300"
          >
            <BookOpen className="w-3.5 h-3.5 text-slate-400" aria-hidden="true" />
            <span>Try a sample</span>
          </h3>

          {onOpenSamples && (
            <button
              id="browse-all-samples-btn"
              type="button"
              onClick={onOpenSamples}
              className="text-xs font-medium text-slate-400 hover:text-slate-200 transition-colors cursor-pointer"
            >
              All samples ({SAMPLE_TEXTS.length}) →
            </button>
          )}
        </div>

        <div className="space-y-1.5">
          {quickSamples.map((sample, idx) => (
            <button
              key={sample.id}
              id={idx === 0 ? 'open-default-sample-btn' : undefined}
              type="button"
              disabled={isProcessing}
              onClick={() => handleQuickSampleSelect(sample)}
              className="group w-full text-left px-3 py-2.5 rounded-xl bg-slate-900/60 hover:bg-slate-800/80 border border-slate-800 hover:border-slate-700 transition-all flex items-center justify-between gap-3 cursor-pointer disabled:opacity-50 disabled:cursor-not-allowed focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-400"
            >
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <span className="text-xs font-semibold text-slate-200 group-hover:text-white truncate">
                    {sample.title}
                  </span>
                  {idx === 0 && (
                    <span className="text-[10px] px-1.5 py-0.5 rounded bg-slate-800 text-slate-300 font-medium shrink-0">
                      Sample
                    </span>
                  )}
                </div>
                <div className="text-[11px] text-slate-500 mt-0.5">
                  {sample.wordCount} words{sample.category ? ` • ${sample.category}` : ''}
                </div>
              </div>
              <span className="text-xs font-medium text-red-400 group-hover:translate-x-0.5 transition-transform shrink-0">
                Open →
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
};
