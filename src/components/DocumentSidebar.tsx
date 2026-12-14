import React, { useState, useEffect, useRef } from 'react';
import { 
  Layers, 
  FilePlus2,
  Play, 
  RotateCcw, 
  ArrowRight,
  PanelLeftClose,
  BookOpen,
  History,
  Trash2
} from 'lucide-react';
import { 
  ReaderSettings, 
  ReaderDocumentHandle, 
  DocumentMetadata, 
  DocumentStructure, 
  ResolvedDocumentPosition,
  StructuralNode,
  SearchResult,
  SavedDocument,
  ReaderDocument
} from '../types';
import {
  THEME_CONFIGS,
  getHighlightThemeTokens,
  getSemanticChipClass,
} from '../utils/themeStyles';
import { 
  classifyDocumentSize, 
  formatSourceAwareSummary, 
  formatSourceAwarePosition 
} from '../services/structure/documentSizeClassifier';
import { DocumentMinimap } from './DocumentMinimap';
import { PageJumpControl } from './PageJumpControl';
import { ChapterNavPanel } from './ChapterNavPanel';
import { DocumentSearchBox } from './DocumentSearchBox';
import { InputHub } from './InputHub/InputHub';
import { SAMPLE_TEXTS } from '../data/sampleTexts';
import { isRtlText } from '../utils/textParser';
import { documentStorageService } from '../services/document/documentStorageService';
import { resolveOverviewStats } from '../services/document/overviewStats';
import { useDialogFocusTrap } from '../hooks/useDialogFocusTrap';

/**
 * Formats a date to the required display format:
 * "yyyy-mm-dd  hh:mm AM/PM"
 */
export function formatHistoryDate(dateInput?: string | number | Date): string {
  if (!dateInput) return '';
  const date = new Date(dateInput);
  if (isNaN(date.getTime())) {
    return String(dateInput);
  }
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');

  let hours = date.getHours();
  const ampm = hours >= 12 ? 'PM' : 'AM';
  hours = hours % 12;
  hours = hours ? hours : 12;
  const formattedHours = String(hours).padStart(2, '0');
  const minutes = String(date.getMinutes()).padStart(2, '0');

  return `${year}-${month}-${day}  ${formattedHours}:${minutes} ${ampm}`;
}

interface DocumentSidebarProps {
  isOpen: boolean;
  onClose: () => void;
  onOpen: (tab?: 'overview' | 'input') => void;
  activeTab: 'overview' | 'input';
  onTabChange: (tab: 'overview' | 'input') => void;
  
  // Overview & Contents Props
  documentId: string;
  handle?: ReaderDocumentHandle | null;
  metadata?: DocumentMetadata | null;
  structure?: DocumentStructure | null;
  totalWords?: number;
  currentWordIndex: number;
  onNavigateToPosition: (resolved: ResolvedDocumentPosition | { globalWordIndex: number }) => void;
  onStartFromBeginning: () => void;
  
  // Universal Text Input Hub Props
  currentText?: string;
  currentTitle: string;
  onApplyText: (text: string, title?: string) => void;
  onImportDocument?: (doc: ReaderDocument) => void;
  savedDocuments: SavedDocument[];
  onDeleteDocument?: (id: string) => void;
  onOpenExtensionHub?: () => void;
  initialDroppedFile?: File | null;
  onClearDroppedFile?: () => void;
  initialDroppedUrl?: string | null;
  onClearDroppedUrl?: () => void;
  initialDroppedText?: string | null;
  onClearDroppedText?: () => void;
  isWindowDragging?: boolean;
  isFullscreen?: boolean;

  // General Props
  settings: ReaderSettings;
  isIdle?: boolean;
}

export const DocumentSidebar: React.FC<DocumentSidebarProps> = ({
  isOpen,
  onClose,
  onOpen,
  activeTab,
  onTabChange,
  documentId,
  handle,
  metadata,
  structure,
  totalWords: fallbackTotalWords,
  currentWordIndex,
  onNavigateToPosition,
  onStartFromBeginning,
  currentText = '',
  currentTitle,
  onApplyText,
  onImportDocument,
  savedDocuments,
  onDeleteDocument,
  onOpenExtensionHub,
  initialDroppedFile,
  onClearDroppedFile,
  initialDroppedUrl,
  onClearDroppedUrl,
  initialDroppedText,
  onClearDroppedText,
  isWindowDragging = false,
  isFullscreen = false,
  settings,
  isIdle = false,
}) => {
  const [resolvedPosition, setResolvedPosition] = useState<ResolvedDocumentPosition | null>(null);
  const [overviewSubTab, setOverviewSubTab] = useState<'overview' | 'samples' | 'history'>('overview');
  const sidebarRef = useRef<HTMLElement>(null);

  useDialogFocusTrap({
    isOpen,
    containerRef: sidebarRef,
    onClose,
  });

  const theme = THEME_CONFIGS[settings.theme] || THEME_CONFIGS.midnight;
  const highlightTokens = getHighlightThemeTokens(settings.highlightColor, settings.theme);

  // Resolve current reading position when sidebar opens or word index changes
  useEffect(() => {
    if (!isOpen || !documentId) return;

    let isMounted = true;
    const targetIdx = Math.max(0, currentWordIndex);

    if (handle && handle.resolveWordIndex) {
      handle.resolveWordIndex(targetIdx).then((res) => {
        if (isMounted) setResolvedPosition(res);
      }).catch(() => {});
    }

    return () => {
      isMounted = false;
    };
  }, [isOpen, documentId, handle, currentWordIndex]);

  const overviewStats = resolveOverviewStats({
    documentId,
    metadata,
    structure,
    savedDocuments,
    fallbackTotalWords,
    currentTitle,
  });

  const totalWords = overviewStats.totalWords;
  const pageCount = overviewStats.pageCount;
  const sourceType = overviewStats.sourceType;
  const displayTitle = overviewStats.displayTitle;
  const chapters = structure?.chapters || [];

  const sizeInfo = classifyDocumentSize({
    totalWords,
    pageCount,
    totalCharacters: overviewStats.totalCharacters,
    sourceType,
  });

  const summarySubtitle = formatSourceAwareSummary({
    sourceType,
    wordCount: totalWords,
    pageCount,
    chapterCount: chapters.length,
  });

  const locationSubtitle = formatSourceAwarePosition({
    sourceType,
    resolved: resolvedPosition,
    totalWords,
    pageCount,
    structure,
  });

  // Jump handlers for Overview
  const handleJumpPage = async (pageNum: number) => {
    try {
      if (handle && handle.resolvePage) {
        const resolved = await handle.resolvePage(pageNum);
        onNavigateToPosition(resolved);
        onClose();
      } else if (structure?.pages) {
        const p = structure.pages[pageNum - 1];
        if (p) {
          onNavigateToPosition({ globalWordIndex: p.startWordIndex });
          onClose();
        }
      }
    } catch (err) {
      console.warn('Failed to jump to page:', err);
    }
  };

  const handleSelectChapter = async (node: StructuralNode) => {
    try {
      if (handle && handle.resolveChapter) {
        const resolved = await handle.resolveChapter(node.id);
        onNavigateToPosition(resolved);
        onClose();
      } else {
        onNavigateToPosition({ globalWordIndex: node.startWordIndex });
        onClose();
      }
    } catch {
      onNavigateToPosition({ globalWordIndex: node.startWordIndex });
      onClose();
    }
  };

  const handleSelectSearchResult = (result: SearchResult) => {
    onNavigateToPosition({ globalWordIndex: result.globalWordIndex });
    onClose();
  };

  const handleJumpPercent = (pct: number) => {
    const targetWord = Math.round((pct / 100) * Math.max(0, totalWords - 1));
    onNavigateToPosition({ globalWordIndex: targetWord });
    onClose();
  };

  const handleImportDocFromHub = (doc: ReaderDocument) => {
    if (onImportDocument) {
      onImportDocument(doc);
    } else {
      const title = doc.title || doc.fileName || 'Imported Reading';
      onApplyText(doc.content, title);
    }
    // Switch to overview or keep open for immediate table of contents reading
    onTabChange('overview');
  };

  const handleSelectSample = (sample: SavedDocument) => {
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
    if (onImportDocument) {
      onImportDocument(doc);
    } else {
      onApplyText(text, sample.title);
    }
    setOverviewSubTab('overview');
    onClose();
  };

  const handleSelectHistory = async (historyItem: SavedDocument) => {
    let content = historyItem.text;
    if (!content) {
      const dbText = await documentStorageService.getDocumentText(historyItem.id);
      if (dbText) {
        content = dbText;
      }
    }
    if (!content) {
      const sample = SAMPLE_TEXTS.find((s) => s.id === historyItem.id);
      if (sample && sample.text) {
        content = sample.text;
      }
    }
    if (!content) {
      console.warn(`[DocumentSidebar] Could not load text for history document ${historyItem.id}`);
      return;
    }

    const doc: ReaderDocument = {
      id: historyItem.id,
      sourceType: historyItem.sourceType || 'text',
      title: historyItem.title,
      sourceUrl: historyItem.sourceUrl,
      fileName: historyItem.fileName,
      content,
      direction: historyItem.direction || (isRtlText(content) ? 'rtl' : 'ltr'),
      metadata: {
        wordCount: historyItem.wordCount,
      },
    };
    if (onImportDocument) {
      onImportDocument(doc);
    } else {
      onApplyText(content, historyItem.title);
    }
    setOverviewSubTab('overview');
    onClose();
  };

  const hasPreviousProgress = currentWordIndex > 10;

  return (
    <>
      {/* 1. Fullscreen-only Left Edge Toggle Tab (Header shows the visible Open text button otherwise) */}
      {isFullscreen && !isOpen && (
        <button
          id="sidebar-toggle-btn"
          type="button"
          onClick={() => onOpen('input')}
          title="Open text (Ctrl/Cmd + O)"
          aria-label="Open text"
          className={`fixed left-0 top-4 z-30 flex items-center gap-1.5 pl-2.5 pr-3 py-1.5 rounded-r-xl border-y border-r ${theme.borderClass} ${theme.cardBgClass} ${theme.textPrimary} shadow-xl hover:translate-x-1 active:translate-x-0 transition-all duration-300 backdrop-blur-md group select-none ${
            isIdle ? 'opacity-0' : 'opacity-100'
          }`}
        >
          <FilePlus2
            className="w-3.5 h-3.5 shrink-0 group-hover:scale-110 transition-transform"
            style={{ color: highlightTokens.textHex }}
            aria-hidden="true"
          />
          <span className="text-xs font-semibold whitespace-nowrap">Open text</span>
        </button>
      )}

      {/* 2. Left Edge Backdrop Overlay */}
      {isOpen && (
        <div 
          id="sidebar-backdrop"
          onClick={onClose}
          className="fixed inset-0 z-40 bg-black/60 backdrop-blur-xs transition-opacity duration-300 animate-in fade-in"
          aria-hidden="true"
        />
      )}

      {/* 3. Left Sidebar Container */}
      <aside
        id="app-left-sidebar"
        ref={sidebarRef}
        role="dialog"
        aria-modal={isOpen ? true : undefined}
        aria-labelledby="document-sidebar-title"
        aria-hidden={!isOpen}
        inert={!isOpen}
        tabIndex={-1}
        className={`fixed inset-y-0 left-0 z-50 w-full sm:w-[480px] md:w-[520px] max-w-[95vw] flex flex-col ${theme.cardBgClass} border-r ${theme.borderClass} shadow-2xl transition-all duration-300 ease-out focus:outline-none ${
          isOpen ? 'translate-x-0 opacity-100 pointer-events-auto' : '-translate-x-full opacity-0 pointer-events-none'
        }`}
      >
        {/* Sidebar Header */}
        <div className={`flex items-center justify-between px-5 py-3.5 border-b ${theme.borderClass} shrink-0`}>
          <div className="flex items-center gap-2.5 min-w-0 pr-2">
            <div className={`p-2 rounded-xl border shrink-0 ${highlightTokens.badgeClass}`}>
              {activeTab === 'input' ? (
                <FilePlus2 className="w-4 h-4" />
              ) : (
                <Layers className="w-4 h-4" />
              )}
            </div>
            <div className="min-w-0">
              <h2 id="document-sidebar-title" className={`text-sm sm:text-base font-bold ${theme.textPrimary} truncate flex items-center gap-2`}>
                <span>{activeTab === 'input' ? 'Open text' : 'Contents & Library'}</span>
              </h2>
              <p className={`text-xs ${theme.textMuted} truncate`}>
                {activeTab === 'input'
                  ? 'Paste text, open a file, import a link, or try a sample'
                  : displayTitle}
              </p>
            </div>
          </div>

          <button
            id="close-sidebar-btn"
            type="button"
            onClick={onClose}
            title="Close Sidebar (Esc)"
            aria-label="Close Sidebar"
            className={`p-1.5 rounded-lg border ${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors shrink-0`}
          >
            <PanelLeftClose className="w-4 h-4" />
          </button>
        </div>

        {/* Tab Switcher: Open text & Contents & Library */}
        <div className={`flex items-center p-2 border-b ${theme.borderClass} ${theme.bgClass} gap-2 shrink-0 select-none`}>
          <button
            id="sidebar-tab-input-btn"
            type="button"
            onClick={() => onTabChange('input')}
            aria-pressed={activeTab === 'input'}
            className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'input'
                ? `${highlightTokens.badgeClass} border shadow-xs`
                : `border border-transparent ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface}`
            }`}
          >
            <FilePlus2 className="w-3.5 h-3.5" />
            <span>Open text</span>
          </button>

          <button
            id="sidebar-tab-overview-btn"
            type="button"
            onClick={() => onTabChange('overview')}
            aria-pressed={activeTab === 'overview'}
            className={`flex-1 flex items-center justify-center gap-2 px-3 py-2 rounded-lg text-xs font-semibold transition-all ${
              activeTab === 'overview'
                ? `${highlightTokens.badgeClass} border shadow-xs`
                : `border border-transparent ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface}`
            }`}
          >
            <Layers className="w-3.5 h-3.5" />
            <span>Contents &amp; Library</span>
            {chapters.length > 0 && (
              <span className={`hidden sm:inline-block text-[10px] px-1.5 py-0.2 rounded-full border font-mono ${getSemanticChipClass('neutral', theme.isLight)}`}>
                {chapters.length} ch
              </span>
            )}
          </button>
        </div>

        {/* Sidebar Scrollable Body */}
        <div className="flex-1 overflow-y-auto min-h-0">
          {/* TAB 1: Content & Overview */}
          {activeTab === 'overview' && (
            <div className="p-4 sm:p-5 space-y-4">
              {/* Overview Sub-Tabs Switcher */}
              <div className={`flex items-center gap-1.5 p-1 rounded-xl border shrink-0 ${theme.switcherTrackClass}`}>
                <button
                  type="button"
                  id="overview-subtab-overview-btn"
                  onClick={() => setOverviewSubTab('overview')}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    overviewSubTab === 'overview'
                      ? `${theme.cardBgClass} ${theme.textPrimary} border ${theme.borderClass} shadow-xs`
                      : `border border-transparent ${theme.textMuted} hover:${theme.textPrimary}`
                  }`}
                >
                  <Layers className={`w-3.5 h-3.5 ${theme.isLight ? 'text-red-700' : 'text-red-300'}`} />
                  <span>Overview</span>
                </button>

                <button
                  type="button"
                  id="overview-subtab-samples-btn"
                  onClick={() => setOverviewSubTab('samples')}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all ${
                    overviewSubTab === 'samples'
                      ? `${theme.cardBgClass} ${theme.textPrimary} border ${theme.borderClass} shadow-xs`
                      : `border border-transparent ${theme.textMuted} hover:${theme.textPrimary}`
                  }`}
                >
                  <BookOpen className={`w-3.5 h-3.5 ${theme.isLight ? 'text-blue-700' : 'text-blue-300'}`} />
                  <span>Sample Library</span>
                </button>

                <button
                  type="button"
                  id="overview-subtab-history-btn"
                  onClick={() => setOverviewSubTab('history')}
                  className={`flex-1 flex items-center justify-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-semibold transition-all relative ${
                    overviewSubTab === 'history'
                      ? `${theme.cardBgClass} ${theme.textPrimary} border ${theme.borderClass} shadow-xs`
                      : `border border-transparent ${theme.textMuted} hover:${theme.textPrimary}`
                  }`}
                >
                  <History className={`w-3.5 h-3.5 ${theme.isLight ? 'text-emerald-700' : 'text-emerald-300'}`} />
                  <span>History</span>
                  {savedDocuments.length > 0 && (
                    <span className={`min-w-4 h-4 px-1 rounded-full border text-[10px] flex items-center justify-center font-mono ${getSemanticChipClass('neutral', theme.isLight)}`}>
                      {savedDocuments.length}
                    </span>
                  )}
                </button>
              </div>

              {/* Sub-Tab: Active Document Overview */}
              {overviewSubTab === 'overview' && (
                <div className="space-y-5">
              {/* Document Overview Metadata Header */}
              <div className="space-y-2 pb-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <span className={`text-[10px] font-mono px-2 py-0.5 rounded border uppercase tracking-wider font-semibold ${getSemanticChipClass('blue', theme.isLight)}`}>
                    {sizeInfo.label}
                  </span>
                  <span className={`text-[10px] font-mono uppercase px-1.5 py-0.5 rounded border ${getSemanticChipClass('neutral', theme.isLight)}`}>
                    {sourceType}
                  </span>
                  <span className={`text-xs ${theme.textMuted} font-mono ml-auto`}>
                    {summarySubtitle}
                  </span>
                </div>

                {/* Primary Action: Continue / Start Reading */}
                <button
                  type="button"
                  onClick={onClose}
                  style={{
                    backgroundColor: highlightTokens.solidBgHex,
                    color: highlightTokens.solidTextHex,
                  }}
                  className="w-full group p-3.5 mt-2 rounded-xl font-bold transition-all shadow-lg hover:brightness-110 flex items-center justify-between cursor-pointer"
                >
                  <div className="flex items-center gap-3 min-w-0">
                    <div className="w-9 h-9 rounded-lg bg-black/20 flex items-center justify-center shrink-0">
                      <Play className="w-4 h-4 fill-white" />
                    </div>
                    <div className="text-left min-w-0">
                      <div className="text-sm font-bold truncate">
                        {hasPreviousProgress ? 'Continue Reading' : 'Start Reading'}
                      </div>
                      <div className="text-xs text-white/95 font-normal font-sans truncate">
                        {locationSubtitle}
                      </div>
                    </div>
                  </div>
                  <ArrowRight className="w-4 h-4 group-hover:translate-x-1 transition-transform shrink-0 ml-2" />
                </button>
              </div>

              {/* Visual Minimap & Progress */}
              <div className={`pt-4 space-y-2 border-t ${theme.borderClass}`}>
                <div className={`flex items-center justify-between text-xs font-semibold ${theme.textPrimary}`}>
                  <span className="text-[11px] uppercase tracking-wider">Visual Minimap &amp; Position</span>
                  <span className={`font-mono text-[11px] ${theme.textMuted}`}>
                    {Math.round((currentWordIndex / Math.max(1, totalWords)) * 100)}%
                  </span>
                </div>
                <DocumentMinimap
                  totalWords={totalWords}
                  currentWordIndex={currentWordIndex}
                  structure={structure}
                  onSeekWordIndex={(idx) => {
                    onNavigateToPosition({ globalWordIndex: idx });
                    onClose();
                  }}
                />
              </div>

              {/* Jump to Location */}
              <div className={`pt-4 space-y-2 border-t ${theme.borderClass}`}>
                <span className={`text-[11px] font-semibold ${theme.textPrimary} uppercase tracking-wider block`}>
                  Jump to Location
                </span>
                <PageJumpControl
                  sourceType={sourceType}
                  themeId={settings.theme}
                  currentPage={resolvedPosition?.pageNumber || 1}
                  totalPages={pageCount}
                  totalSections={chapters.length}
                  currentSection={0}
                  currentPercent={resolvedPosition?.progressPercent || 0}
                  onJumpPage={handleJumpPage}
                  onJumpSection={(secIdx) => {
                    const node = chapters[secIdx];
                    if (node) handleSelectChapter(node);
                  }}
                  onJumpPercent={handleJumpPercent}
                />
              </div>

              {/* Search Within Document */}
              <div className={`pt-4 space-y-2 border-t ${theme.borderClass}`}>
                <span className={`text-[11px] font-semibold ${theme.textPrimary} uppercase tracking-wider block`}>
                  Search Document
                </span>
                <DocumentSearchBox
                  documentId={documentId}
                  themeId={settings.theme}
                  handle={handle}
                  onSelectResult={handleSelectSearchResult}
                  placeholder="Search chapters, keywords, landmarks..."
                />
              </div>

              {/* Contents & Outline Hierarchy */}
              {chapters.length > 0 && (
                <div className={`pt-4 space-y-2 border-t ${theme.borderClass}`}>
                  <span className={`text-[11px] font-semibold ${theme.textPrimary} uppercase tracking-wider block`}>
                    Table of Contents ({chapters.length})
                  </span>
                  <ChapterNavPanel
                    structure={structure}
                    themeId={settings.theme}
                    currentWordIndex={currentWordIndex}
                    sourceType={sourceType}
                    onSelectNode={handleSelectChapter}
                  />
                </div>
              )}

              {/* Footer Actions */}
              <div className={`pt-4 border-t ${theme.borderClass} flex items-center justify-between pb-2`}>
                <button
                  type="button"
                  onClick={() => {
                    onStartFromBeginning();
                    onClose();
                  }}
                  className={`flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors cursor-pointer`}
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>Start from beginning</span>
                </button>

                <button
                  type="button"
                  onClick={onClose}
                  className={`px-3.5 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${theme.accentSurface} ${theme.borderClass} ${theme.textPrimary} hover:brightness-95`}
                >
                  Resume Reader →
                </button>
              </div>
            </div>
          )}

          {/* Sub-Tab 2: Sample Library */}
          {overviewSubTab === 'samples' && (
            <div className="space-y-3">
              <div className="pb-1">
                <h3 className={`text-sm font-bold ${theme.textPrimary}`}>Sample Library</h3>
                <p className={`text-xs ${theme.textMuted} mt-0.5`}>
                  Curated readings designed to benchmark your RSVP speed and focus stamina:
                </p>
              </div>
              <div className="grid grid-cols-1 gap-2.5">
                {SAMPLE_TEXTS.map((sample) => (
                  <button
                    key={sample.id}
                    type="button"
                    onClick={() => handleSelectSample(sample)}
                    className={`group w-full text-left p-3.5 rounded-xl ${theme.inputBg} hover:${theme.accentSurface} border ${theme.borderClass} transition-all cursor-pointer flex flex-col justify-between focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500`}
                  >
                    <div className="w-full">
                      <div className="flex items-center justify-between gap-2 mb-1.5">
                        <span className={`text-xs font-semibold ${theme.textPrimary} transition-colors`}>
                          {sample.title}
                        </span>
                        {sample.category && (
                          <span className={`text-[10px] px-2 py-0.5 rounded-full border font-medium shrink-0 ${getSemanticChipClass('neutral', theme.isLight)}`}>
                            {sample.category}
                          </span>
                        )}
                      </div>
                      <p className={`text-xs ${theme.textMuted} line-clamp-2 leading-relaxed`}>
                        {sample.text}
                      </p>
                    </div>
                    <div className={`w-full flex items-center justify-between mt-2.5 pt-2 border-t ${theme.borderClass} text-[11px] ${theme.textMuted}`}>
                      <span>{sample.wordCount} words</span>
                      <span className="font-semibold group-hover:underline" style={{ color: highlightTokens.textHex }}>
                        Load &amp; Read →
                      </span>
                    </div>
                  </button>
                ))}
              </div>
            </div>
          )}

          {/* Sub-Tab 3: History */}
          {overviewSubTab === 'history' && (
            <div className="space-y-3">
              <div className="pb-1">
                <h3 className={`text-sm font-bold ${theme.textPrimary}`}>Reading History</h3>
                <p className={`text-xs ${theme.textMuted} mt-0.5`}>
                  Previously opened documents and reading sessions:
                </p>
              </div>
              {savedDocuments.length === 0 ? (
                <div className={`p-8 text-center rounded-2xl ${theme.inputBg} border ${theme.borderClass}`}>
                  <History className={`w-8 h-8 ${theme.textMuted} mx-auto mb-2`} />
                  <p className={`text-sm font-medium ${theme.textPrimary}`}>No reading history yet</p>
                  <p className={`text-xs ${theme.textMuted} mt-1`}>
                    Documents you import and read will be automatically saved here for easy resumption.
                  </p>
                </div>
              ) : (
                <div className="space-y-2">
                  {savedDocuments.map((doc) => (
                    <div
                      key={doc.id}
                      className={`p-3.5 rounded-xl ${theme.inputBg} border ${theme.borderClass} flex items-center justify-between group transition-all`}
                    >
                      <div
                        onClick={() => handleSelectHistory(doc)}
                        className="flex-1 min-w-0 cursor-pointer pr-4"
                      >
                        <h4 className={`text-xs sm:text-sm font-semibold ${theme.textPrimary} transition-colors truncate`}>
                          {doc.title}
                        </h4>
                        {doc.excerpt && (
                          <p className={`text-[11px] ${theme.textMuted} mt-0.5 truncate`}>
                            {doc.excerpt}
                          </p>
                        )}
                        <p className={`text-[11px] ${theme.textMuted} mt-0.5 flex items-center gap-2`}>
                          <span>{doc.wordCount} words</span>
                          <span>•</span>
                          <span className="font-mono">{formatHistoryDate(doc.lastReadDate)}</span>
                        </p>
                      </div>

                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => handleSelectHistory(doc)}
                          className={`px-3 py-1.5 rounded-lg border text-xs font-semibold transition-colors cursor-pointer ${theme.accentSurface} ${theme.borderClass} ${theme.textPrimary} hover:brightness-95`}
                        >
                          Read
                        </button>
                        {onDeleteDocument && (
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              onDeleteDocument(doc.id);
                            }}
                            className={`p-1.5 ${theme.textMuted} hover:${theme.textPrimary} rounded-lg hover:${theme.accentSurface} transition-colors cursor-pointer`}
                            title="Remove from history"
                            aria-label={`Remove ${doc.title} from history`}
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        )}
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>
          )}
        </div>
      )}

          {/* TAB 2: Open text */}
          {activeTab === 'input' && (
            <div className="p-4 sm:p-5">
              <InputHub
                currentText={currentText}
                currentTitle={currentTitle}
                onImportDocument={handleImportDocFromHub}
                onSelectSample={handleSelectSample}
                onOpenSamples={() => {
                  onTabChange('overview');
                  setOverviewSubTab('samples');
                }}
                savedDocuments={savedDocuments}
                onDeleteDocument={onDeleteDocument}
                settings={settings}
                onClose={onClose}
                onOpenExtensionHub={onOpenExtensionHub}
                initialDroppedFile={initialDroppedFile}
                onClearDroppedFile={onClearDroppedFile}
                initialDroppedUrl={initialDroppedUrl}
                onClearDroppedUrl={onClearDroppedUrl}
                initialDroppedText={initialDroppedText}
                onClearDroppedText={onClearDroppedText}
                isDraggingOver={isWindowDragging}
              />
            </div>
          )}
        </div>
      </aside>
    </>
  );
};
