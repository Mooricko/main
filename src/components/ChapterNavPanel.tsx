/**
 * Phase 6 Chapter Navigation & Table of Contents (PART G)
 * 
 * Collapsible contents panel displaying:
 * - Chapter/Section title
 * - Structural level (indentation H1, H2, H3)
 * - Page number where available (for PDFs)
 * - Current-location indicator ("You are here" / active badge)
 * - Clicking resolves position and jumps immediately
 */

import React, { useState } from 'react';
import { 
  ChevronDown, 
  ChevronRight, 
  BookOpen, 
  Bookmark, 
  CheckCircle2,
  List
} from 'lucide-react';
import { StructuralNode, DocumentStructure, InputSourceType, ThemeId } from '../types';
import { getTheme } from '../utils/themeStyles';

interface ChapterNavPanelProps {
  structure?: DocumentStructure | null;
  currentWordIndex: number;
  sourceType?: InputSourceType;
  onSelectNode: (node: StructuralNode) => void;
  className?: string;
  isCollapsible?: boolean;
  defaultExpanded?: boolean;
  themeId?: ThemeId;
}

export const ChapterNavPanel: React.FC<ChapterNavPanelProps> = ({
  structure,
  currentWordIndex,
  sourceType,
  onSelectNode,
  className = '',
  isCollapsible = false,
  defaultExpanded = true,
  themeId = 'midnight',
}) => {
  const [isExpanded, setIsExpanded] = useState(defaultExpanded);
  const theme = getTheme(themeId);

  // Combine top-level chapters or sections
  const nodes = (structure?.chapters && structure.chapters.length > 0)
    ? structure.chapters
    : (structure?.sections || []);

  if (!structure || nodes.length === 0) {
    return (
      <div className={`p-4 rounded-xl ${theme.inputBg} border ${theme.borderClass} text-center ${className}`}>
        <p className={`text-xs ${theme.textMuted}`}>No table of contents or chapters detected for this document.</p>
      </div>
    );
  }

  return (
    <div className={`flex flex-col rounded-xl border ${theme.borderClass} ${theme.inputBg} overflow-hidden ${className}`}>
      {/* Panel Header */}
      {isCollapsible ? (
        <button
          type="button"
          onClick={() => setIsExpanded((prev) => !prev)}
          className={`flex items-center justify-between px-4 py-2.5 ${theme.accentSurface} hover:brightness-95 transition-colors text-left`}
        >
          <div className={`flex items-center gap-2 text-xs font-bold ${theme.textPrimary}`}>
            <List className={`w-4 h-4 ${theme.isLight ? 'text-red-700' : 'text-red-400'}`} />
            <span>Contents ({nodes.length})</span>
          </div>
          <div className={theme.textMuted}>
            {isExpanded ? <ChevronDown className="w-4 h-4" /> : <ChevronRight className="w-4 h-4" />}
          </div>
        </button>
      ) : (
        <div className={`flex items-center justify-between px-4 py-2.5 ${theme.accentSurface} border-b ${theme.borderClass} text-left`}>
          <div className={`flex items-center gap-2 text-xs font-bold ${theme.textPrimary}`}>
            <List className={`w-4 h-4 ${theme.isLight ? 'text-red-700' : 'text-red-400'}`} />
            <span>Contents ({nodes.length})</span>
          </div>
          <span className={`text-[10px] ${theme.textMuted} font-mono`}>
            {sourceType === 'pdf' ? 'Page-Indexed' : 'Structural'}
          </span>
        </div>
      )}

      {/* List of chapters/sections */}
      {isExpanded && (
        <div className={`divide-y ${theme.isLight ? 'divide-slate-200' : 'divide-slate-800/60'} max-h-72 overflow-y-auto pr-1`}>
          {nodes.map((node, index) => {
            const isCurrent =
              currentWordIndex >= node.startWordIndex &&
              currentWordIndex <= node.endWordIndex;

            const isPast = currentWordIndex > node.endWordIndex;
            const levelIndent = Math.min(32, Math.max(0, ((node.level || 1) - 1) * 14));

            return (
              <button
                key={node.id || `node-${index}`}
                type="button"
                onClick={() => onSelectNode(node)}
                className={`w-full flex items-center justify-between px-4 py-2 text-left text-xs transition-colors group ${
                  isCurrent
                    ? theme.isLight
                      ? 'bg-red-50 text-red-700 font-semibold border-l-2 border-red-600'
                      : 'bg-red-500/20 text-red-300 font-semibold border-l-2 border-red-400'
                    : `${theme.textPrimary} hover:${theme.accentSurface}`
                }`}
                style={{ paddingLeft: `${16 + levelIndent}px` }}
              >
                <div className="flex items-center gap-2 min-w-0 pr-3">
                  <span className={`text-[10px] font-mono shrink-0 ${
                    isCurrent
                      ? theme.isLight ? 'text-red-700' : 'text-red-300'
                      : theme.textMuted
                  }`}>
                    {String(index + 1).padStart(2, '0')}
                  </span>

                  <span className="truncate transition-colors">
                    {node.title}
                  </span>

                  {isCurrent && (
                    <span className="shrink-0 px-1.5 py-0.2 rounded text-[9px] font-semibold bg-red-600 text-white shadow-sm">
                      Current
                    </span>
                  )}
                </div>

                <div className={`shrink-0 flex items-center gap-2 text-[11px] ${theme.textMuted} font-mono`}>
                  {node.pageStart !== undefined && (
                    <span>p. {node.pageStart}</span>
                  )}
                  {isPast && !isCurrent && (
                    <CheckCircle2 className={`w-3 h-3 ${theme.isLight ? 'text-emerald-700' : 'text-emerald-400'}`} />
                  )}
                </div>
              </button>
            );
          })}
        </div>
      )}
    </div>
  );
};
