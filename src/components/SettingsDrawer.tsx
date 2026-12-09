import React, { useState, useEffect, useRef, useMemo } from 'react';
import { RotateCcw, Search, Sliders, X } from 'lucide-react';
import { useDialogFocusTrap, isTopmostDialog } from '../hooks/useDialogFocusTrap';
import { useTtsSettings } from '../hooks/useTtsSettings';
import { ReaderSettings, WarmupStatus } from '../types';
import { HIGHLIGHT_COLORS, THEME_CONFIGS } from '../utils/themeStyles';
import {
  SETTINGS_TABS,
  SettingsTabId,
  SettingItemId,
  filterSettingsCatalog,
} from '../utils/settingsCatalog';
import { AppearanceSettingItem, isAppearanceSettingId } from './settings/AppearanceSection';
import { FocusSettingItem, isFocusSettingId } from './settings/FocusSection';
import { PacingSettingItem, isPacingSettingId } from './settings/PacingSection';
import { AudioSettingItem, isAudioSettingId } from './settings/AudioSection';

interface SettingsDrawerProps {
  isOpen: boolean;
  onClose: () => void;
  settings: ReaderSettings;
  onUpdateSettings: (updater: Partial<ReaderSettings>) => void;
  onResetDefaults: () => void;
  onOpenTimerModal?: () => void;
  warmupStatus?: WarmupStatus;
  onResetWarmup?: () => void;
  isFarsiContent?: boolean;
}

export const SettingsDrawer: React.FC<SettingsDrawerProps> = ({
  isOpen,
  onClose,
  settings,
  onUpdateSettings,
  onResetDefaults,
  onOpenTimerModal,
  warmupStatus,
  onResetWarmup,
  isFarsiContent = false,
}) => {
  const [activeTab, setActiveTab] = useState<SettingsTabId>('appearance');
  const [searchQuery, setSearchQuery] = useState('');
  const searchInputRef = useRef<HTMLInputElement>(null);
  const bodyScrollRef = useRef<HTMLDivElement>(null);
  const drawerRef = useRef<HTMLElement>(null);

  const tts = useTtsSettings({
    settings,
    onUpdateSettings,
    isFarsiContent,
  });

  // Clear search filter when drawer closes so re-opening starts fresh
  useEffect(() => {
    if (!isOpen) {
      setSearchQuery('');
    }
  }, [isOpen]);

  useDialogFocusTrap({
    isOpen,
    containerRef: drawerRef,
    onClose,
  });

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: MouseEvent | TouchEvent) => {
      if (!isTopmostDialog(drawerRef.current)) return;

      const target = event.target as HTMLElement;
      if (target?.closest?.('#open-settings-btn')) return;

      if (drawerRef.current && !drawerRef.current.contains(target as Node)) {
        onClose();
      }
    };

    document.addEventListener('mousedown', handlePointerDown);
    document.addEventListener('touchstart', handlePointerDown);
    return () => {
      document.removeEventListener('mousedown', handlePointerDown);
      document.removeEventListener('touchstart', handlePointerDown);
    };
  }, [isOpen, onClose]);

  const handleSelectTab = (tabId: SettingsTabId) => {
    setActiveTab(tabId);
    if (searchQuery) {
      setSearchQuery('');
    }
    if (bodyScrollRef.current) {
      bodyScrollRef.current.scrollTop = 0;
    }
  };

  const handleClearSearch = () => {
    setSearchQuery('');
    searchInputRef.current?.focus();
  };

  const searchResult = useMemo(() => filterSettingsCatalog(searchQuery), [searchQuery]);
  const activeTabMeta = useMemo(
    () => SETTINGS_TABS.find((t) => t.id === activeTab) || SETTINGS_TABS[0],
    [activeTab]
  );
  const activeTabItems = useMemo(
    () => searchResult.groupedMatches.find((g) => g.tab.id === activeTab)?.items || [],
    [searchResult.groupedMatches, activeTab]
  );

  const theme = THEME_CONFIGS[settings.theme];
  const highlight = HIGHLIGHT_COLORS[settings.highlightColor];
  const isLightSurface = settings.theme === 'light' || settings.theme === 'sepia';

  const rowSurfaceClass = `rounded-xl border ${theme.borderClass} ${theme.accentSurface}`;
  const inputFieldClass = `w-full px-2.5 py-1.5 rounded-lg border ${theme.borderClass} ${theme.inputBg} ${theme.textPrimary} text-xs focus:outline-none focus:ring-2 focus:ring-red-500/30 transition-colors`;

  const sharedSectionProps = {
    settings,
    onUpdateSettings,
    theme,
    highlight,
    rowSurfaceClass,
    inputFieldClass,
  };

  const renderSettingItem = (id: SettingItemId): React.ReactNode => {
    if (isAppearanceSettingId(id)) {
      return <AppearanceSettingItem key={id} itemId={id} {...sharedSectionProps} />;
    }
    if (isFocusSettingId(id)) {
      return <FocusSettingItem key={id} itemId={id} {...sharedSectionProps} />;
    }
    if (isPacingSettingId(id)) {
      return (
        <PacingSettingItem
          key={id}
          itemId={id}
          {...sharedSectionProps}
          warmupStatus={warmupStatus}
          onResetWarmup={onResetWarmup}
          onOpenTimerModal={onOpenTimerModal}
          onClose={onClose}
        />
      );
    }
    if (isAudioSettingId(id)) {
      return (
        <AudioSettingItem
          key={id}
          itemId={id}
          {...sharedSectionProps}
          isFarsiContent={isFarsiContent}
          tts={tts}
        />
      );
    }
    return null;
  };

  return (
    <>
      {/* Backdrop Overlay */}
      {isOpen && (
        <div
          id="settings-drawer-backdrop"
          onClick={onClose}
          className="fixed inset-0 z-50 bg-black/60 backdrop-blur-xs transition-opacity duration-200 animate-in fade-in"
          aria-hidden="true"
        />
      )}

      {/* Settings Drawer Container */}
      <aside
        id="settings-drawer"
        ref={drawerRef}
        role="dialog"
        aria-modal={isOpen ? true : undefined}
        aria-labelledby="settings-drawer-title"
        aria-hidden={!isOpen}
        inert={!isOpen}
        tabIndex={-1}
        className={`fixed inset-y-0 right-0 z-50 w-full sm:w-[480px] md:w-[520px] max-w-[95vw] flex flex-col ${theme.cardBgClass} border-l ${theme.borderClass} shadow-2xl transition-all duration-200 ease-out focus:outline-none ${
          isOpen ? 'translate-x-0 opacity-100 pointer-events-auto' : 'translate-x-full opacity-0 pointer-events-none'
        }`}
      >
        {/* Sticky Header */}
        <div className={`flex items-center justify-between px-6 py-4 border-b ${theme.borderClass} shrink-0`}>
          <div className="flex items-center gap-2.5">
            <div className="p-2 rounded-xl bg-red-500/10 text-red-500 border border-red-500/20">
              <Sliders className="w-4 h-4" />
            </div>
            <div>
              <h3 id="settings-drawer-title" className={`text-base font-bold ${theme.textPrimary}`}>Reading Settings</h3>
              <p className={`text-xs ${theme.textMuted}`}>
                Tune appearance, focus guides, pacing, and audio
              </p>
            </div>
          </div>

          <button
            id="close-settings-drawer-btn"
            type="button"
            onClick={onClose}
            aria-label="Close Settings"
            className={`p-2 rounded-lg border ${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors cursor-pointer`}
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Sticky Search Bar + 4 Top Category Tabs */}
        <div className={`px-6 pt-3.5 pb-3 border-b ${theme.borderClass} ${theme.cardBgClass} space-y-3 shrink-0`}>
          {/* Search Input */}
          <div className="relative">
            <Search
              className={`w-4 h-4 ${theme.textMuted} absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none`}
              aria-hidden="true"
            />
            <input
              ref={searchInputRef}
              id="settings-search-input"
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Escape' && searchQuery) {
                  e.preventDefault();
                  e.stopPropagation();
                  setSearchQuery('');
                }
              }}
              placeholder="Search settings (font, ORP, warm-up, voice, Farsi)..."
              aria-label="Search settings across all categories"
              className={`w-full pl-9 pr-9 py-2 rounded-xl border ${theme.borderClass} ${theme.inputBg} ${theme.textPrimary} placeholder:text-slate-400 text-xs focus:outline-none focus:ring-2 focus:ring-red-500/30 transition-colors`}
            />
            {searchQuery && (
              <button
                id="settings-search-clear-btn"
                type="button"
                onClick={handleClearSearch}
                aria-label="Clear settings search"
                className={`absolute right-2.5 top-1/2 -translate-y-1/2 p-1 rounded-md ${theme.textMuted} hover:${theme.textPrimary} transition-colors cursor-pointer`}
              >
                <X className="w-3.5 h-3.5" />
              </button>
            )}
          </div>

          {/* 4-Tab Segmented Navigation */}
          <div
            role="tablist"
            aria-label="Settings categories"
            className={`grid grid-cols-4 p-1 rounded-xl border ${theme.borderClass} ${theme.accentSurface} gap-1 select-none`}
          >
            {SETTINGS_TABS.map((tab) => {
              const isSelected = !searchResult.isSearching && activeTab === tab.id;
              return (
                <button
                  key={tab.id}
                  id={`settings-tab-${tab.id}`}
                  role="tab"
                  type="button"
                  aria-selected={isSelected}
                  aria-controls={`settings-panel-${tab.id}`}
                  onClick={() => handleSelectTab(tab.id)}
                  className={`py-2 px-2 rounded-lg text-xs font-semibold whitespace-nowrap shrink-0 transition-all cursor-pointer ${
                    isSelected
                      ? 'text-white shadow-xs'
                      : `${theme.textMuted} hover:${theme.textPrimary}`
                  }`}
                  style={isSelected ? { backgroundColor: highlight.hex } : undefined}
                >
                  {tab.label}
                </button>
              );
            })}
          </div>
        </div>

        {/* Scrollable Body */}
        <div ref={bodyScrollRef} className="px-6 py-5 flex-1 overflow-y-auto">
          {searchResult.isSearching ? (
            <div className="space-y-5">
              {/* Quiet inline match count */}
              <div className={`flex items-center justify-between text-xs ${theme.textMuted}`}>
                <span className="tabular-nums">
                  {searchResult.totalMatches}{' '}
                  {searchResult.totalMatches === 1 ? 'setting matches' : 'settings match'} &ldquo;
                  {searchQuery.trim()}&rdquo;
                </span>
                <button
                  type="button"
                  onClick={handleClearSearch}
                  className="text-red-500 hover:underline font-medium cursor-pointer"
                >
                  Clear search
                </button>
              </div>

              {searchResult.totalMatches === 0 ? (
                <div
                  className={`py-10 px-4 text-center rounded-xl border ${theme.borderClass} ${theme.accentSurface} space-y-2.5`}
                >
                  <p className={`text-sm font-semibold ${theme.textPrimary}`}>
                    No settings found for &ldquo;{searchQuery.trim()}&rdquo;
                  </p>
                  <p className={`text-xs ${theme.textMuted}`}>
                    Try keywords like theme, font, size, ORP, blur, warm-up, timer, metronome, or Farsi.
                  </p>
                  <button
                    type="button"
                    onClick={handleClearSearch}
                    className={`mt-1 inline-flex items-center gap-1.5 px-4 py-2 rounded-lg border ${theme.borderClass} ${
                      isLightSurface ? 'bg-white text-slate-900' : theme.cardBgClass + ' ' + theme.textPrimary
                    } text-xs font-semibold hover:border-red-500/40 transition-colors cursor-pointer`}
                  >
                    Clear search
                  </button>
                </div>
              ) : (
                <div className="space-y-6">
                  {searchResult.groupedMatches.map((group) => (
                    <section key={group.tab.id} className="space-y-3">
                      <div className={`flex items-center justify-between pb-1.5 border-b ${theme.borderClass}`}>
                        <h4 className={`text-xs font-bold tracking-wide ${theme.textPrimary}`}>
                          {group.tab.label}
                        </h4>
                        <span className={`text-[11px] tabular-nums ${theme.textMuted}`}>
                          {group.items.length} {group.items.length === 1 ? 'match' : 'matches'}
                        </span>
                      </div>
                      <div className="space-y-3.5">
                        {group.items.map((item) => renderSettingItem(item.id))}
                      </div>
                    </section>
                  ))}
                </div>
              )}
            </div>
          ) : (
            <div
              role="tabpanel"
              id={`settings-panel-${activeTab}`}
              aria-labelledby={`settings-tab-${activeTab}`}
              className="space-y-4"
            >
              <p className={`text-xs ${theme.textMuted}`}>{activeTabMeta.description}</p>
              <div className="space-y-4">
                {activeTabItems.map((item) => renderSettingItem(item.id))}
              </div>
            </div>
          )}
        </div>

        {/* About / Attribution & Sticky Footer */}
        <div className={`border-t ${theme.borderClass} ${theme.accentSurface} shrink-0`}>
          <div className={`px-6 pt-2.5 pb-1 text-[10px] ${theme.textMuted} flex items-center justify-between gap-2 flex-wrap`}>
            <span>
              Powered by{' '}
              <a
                href="https://huggingface.co/mehdi-hf/tiny-ava"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-red-400 transition-colors"
              >
                tiny-ava (Mehdi Allahyari / OncillaAI)
              </a>{' '}
              (CC BY 4.0) ·{' '}
              <a
                href="https://huggingface.co/onnx-community/Kokoro-82M-v1.0-ONNX"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-blue-400 transition-colors"
              >
                Kokoro-82M (hexgrad / onnx-community)
              </a>{' '}
              (Apache 2.0) ·{' '}
              <a
                href="https://huggingface.co/onnx-community/KittenTTS-Micro-v0.8-ONNX"
                target="_blank"
                rel="noopener noreferrer"
                className="underline hover:text-emerald-400 transition-colors"
              >
                KittenTTS (KittenML)
              </a>{' '}
              (Apache-2.0)
            </span>
          </div>
          <div className="flex items-center justify-between px-6 py-3">
            <button
              id="reset-settings-defaults-btn"
              type="button"
              onClick={onResetDefaults}
              className={`flex items-center gap-1.5 text-xs font-medium ${theme.textMuted} hover:${theme.textPrimary} transition-colors cursor-pointer`}
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Reset Defaults</span>
            </button>

            <button
              type="button"
              onClick={onClose}
              className="px-5 py-2 rounded-xl text-white font-semibold text-xs transition-transform active:scale-95 shadow-sm cursor-pointer"
              style={{ backgroundColor: highlight.hex }}
            >
              Done
            </button>
          </div>
        </div>
      </aside>
    </>
  );
};
