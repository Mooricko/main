import React from 'react';
import { 
  FilePlus2,
  Settings, 
  Maximize2, 
  Minimize2, 
  Eye,
  AlignLeft,
  Sun,
  Moon,
  Timer,
  BellOff,
  Activity
} from 'lucide-react';
import { ReaderSettings, ReaderViewMode } from '../types';
import { THEME_CONFIGS, getHighlightThemeTokens } from '../utils/themeStyles';
import { KhoroosLogo } from './KhoroosLogo';

interface HeaderProps {
  settings: ReaderSettings;
  onUpdateSettings: (updater: Partial<ReaderSettings>) => void;
  viewMode: ReaderViewMode;
  onToggleViewMode: (mode: ReaderViewMode) => void;
  onOpenTextInput?: () => void;
  onOpenOverview?: () => void;
  onOpenSidebar?: () => void;
  onOpenSettings: () => void;
  onOpenShortcuts: () => void;
  isFullscreen: boolean;
  onToggleFullscreen: () => void;
  currentTitle: string;
  isIdle?: boolean;
  timerFormatted?: string;
  isTimerRunning?: boolean;
  isTimerSet?: boolean;
  onOpenTimerModal?: () => void;
  onOpenStatsModal?: () => void;
}

export const Header: React.FC<HeaderProps> = ({
  settings,
  onUpdateSettings,
  viewMode,
  onToggleViewMode,
  onOpenTextInput,
  onOpenSettings,
  onOpenShortcuts,
  isFullscreen,
  onToggleFullscreen,
  currentTitle,
  isIdle = false,
  timerFormatted = '00:00',
  isTimerRunning = false,
  isTimerSet = false,
  onOpenTimerModal,
  onOpenStatsModal,
}) => {
  const theme = THEME_CONFIGS[settings.theme] || THEME_CONFIGS.midnight;
  const highlightTokens = getHighlightThemeTokens(settings.highlightColor, settings.theme);

  return (
    <header
      id="app-header"
      className={`w-full border-b ${theme.borderClass} ${theme.cardBgClass} transition-opacity duration-700 ease-out z-30 shrink-0 flex flex-col [@media(max-height:500px)_and_(min-width:640px)]:flex-row [@media(max-height:500px)_and_(min-width:640px)]:items-center [@media(max-height:500px)_and_(min-width:640px)]:justify-between [@media(max-height:500px)_and_(min-width:640px)]:px-4 [@media(max-height:500px)_and_(min-width:640px)]:py-1 [@media(max-height:500px)_and_(min-width:640px)]:gap-2 ${
        isIdle ? 'opacity-0' : 'opacity-100'
      }`}
    >
      <div className="w-full max-w-7xl mx-auto px-2.5 py-1.5 sm:px-6 sm:py-2.5 flex items-center justify-between gap-2 sm:gap-3 [@media(max-height:500px)_and_(min-width:640px)]:contents">
        {/* Brand & Document Name */}
        <div className="flex items-center gap-2 sm:gap-3 min-w-0 [@media(max-height:500px)_and_(min-width:640px)]:order-1">
          <div 
            className="flex items-center justify-center w-8 h-8 sm:w-9 sm:h-9 [@media(max-height:500px)]:w-7 [@media(max-height:500px)]:h-7 rounded-xl bg-white border border-slate-700/40 text-black shrink-0 shadow-sm overflow-hidden p-1 transition-transform hover:scale-105"
            title="Khoroos Reader"
          >
            <KhoroosLogo className="w-full h-full text-black" />
          </div>

          <div className="min-w-0">
            <div className="flex items-center gap-2">
              <h1 className={`text-sm sm:text-lg [@media(max-height:500px)]:text-sm font-bold tracking-tight ${theme.textPrimary} truncate`}>
                Khoroos Reader
              </h1>
            </div>
            <p className={`text-[11px] sm:text-xs ${theme.textMuted} truncate max-w-[140px] sm:max-w-xs md:max-w-md [@media(max-height:500px)]:hidden`}>
              {currentTitle}
            </p>
          </div>
        </div>

        {/* Action Controls */}
        <div className="flex items-center gap-1 sm:gap-2 select-none shrink-0 [@media(max-height:500px)_and_(min-width:640px)]:order-3">
          {/* Reading Statistics & Analytics Button */}
          {onOpenStatsModal && (
            <button
              id="open-stats-modal-btn"
              type="button"
              onClick={onOpenStatsModal}
              title="Reading Statistics & Heatmap Analytics (Average WPM, words read, sessions)"
              aria-label="Reading Statistics"
              className={`flex items-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border text-xs font-semibold ${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-all shadow-xs`}
            >
              <Activity className={`w-3.5 h-3.5 ${theme.isLight ? 'text-emerald-700' : 'text-emerald-400'}`} />
              <span className="hidden md:inline [@media(max-height:500px)]:hidden">Stats</span>
            </button>
          )}

          {/* Focus Timer Button */}
          {onOpenTimerModal && (
            <button
              id="open-timer-modal-btn"
              type="button"
              onClick={onOpenTimerModal}
              title={isTimerSet ? `Focus Session: ${timerFormatted} remaining (Click to configure)` : 'Start Focus Timer'}
              aria-label="Focus Timer"
              className={`flex items-center gap-1.5 p-1.5 sm:px-2.5 sm:py-1.5 rounded-lg border text-xs font-semibold transition-all ${
                isTimerSet
                  ? `${highlightTokens.badgeClass} border font-mono shadow-xs`
                  : `${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface}`
              }`}
            >
              <Timer className={`w-3.5 h-3.5 ${isTimerRunning ? 'animate-pulse' : ''}`} />
              <span className={isTimerSet ? 'font-mono' : 'hidden md:inline [@media(max-height:500px)]:hidden'}>
                {isTimerSet ? timerFormatted : 'Timer'}
              </span>
              {isTimerSet && settings.doNotDisturb && (
                <span title="Do Not Disturb Active">
                  <BellOff className="w-3 h-3" />
                </span>
              )}
            </button>
          )}

          {/* Dark / Light Mode Toggle Button */}
          <button
            id="toggle-dark-light-theme-btn"
            type="button"
            onClick={() => {
              const nextTheme = settings.theme === 'light' ? 'midnight' : 'light';
              onUpdateSettings({ theme: nextTheme });
            }}
            title={settings.theme === 'light' ? 'Switch to Dark Mode' : 'Switch to Light Mode'}
            aria-label="Toggle Dark/Light Mode"
            className={`p-1.5 sm:p-2 [@media(max-height:500px)]:p-1.5 rounded-lg border ${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors`}
          >
            {settings.theme === 'light' ? (
              <Moon className="w-4 h-4 text-slate-700" />
            ) : (
              <Sun className={`w-4 h-4 ${theme.isLight ? 'text-amber-700' : 'text-amber-300'}`} />
            )}
          </button>

          {/* Help & Keyboard Shortcuts Button */}
          <button
            id="open-extension-hub-btn"
            type="button"
            onClick={onOpenShortcuts}
            title="Help & Keyboard Shortcuts (?)"
            aria-label="Help & Keyboard Shortcuts"
            className={`p-1.5 sm:p-2 [@media(max-height:500px)]:p-1.5 rounded-lg border ${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors flex items-center justify-center`}
          >
            <span className="w-4 h-4 flex items-center justify-center text-xs font-bold leading-none select-none">
              ?
            </span>
          </button>

          {/* Settings Drawer Button */}
          <button
            id="open-settings-btn"
            type="button"
            onClick={onOpenSettings}
            title="Settings"
            aria-label="Settings"
            className={`p-1.5 sm:p-2 [@media(max-height:500px)]:p-1.5 rounded-lg border ${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors`}
          >
            <Settings className="w-4 h-4" />
          </button>

          {/* Fullscreen Mode Button */}
          <button
            id="toggle-fullscreen-btn"
            type="button"
            onClick={onToggleFullscreen}
            title={isFullscreen ? 'Exit Fullscreen' : 'Enter Distraction-Free Fullscreen'}
            aria-label="Toggle Fullscreen"
            className={`p-1.5 sm:p-2 [@media(max-height:500px)]:p-1.5 rounded-lg border ${theme.borderClass} ${theme.textMuted} hover:${theme.textPrimary} hover:${theme.accentSurface} transition-colors`}
          >
            {isFullscreen ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
          </button>
        </div>
      </div>

      {/* Mode Switcher & Direct Open Text Action (moves inline on short landscape viewports) */}
      <div 
        id="mode-switcher-bar"
        className={`w-full border-t ${theme.borderClass} ${theme.bgClass} py-1 sm:py-1.5 px-2.5 sm:px-6 flex items-center justify-between sm:justify-center gap-2 sm:gap-3 [@media(max-height:500px)_and_(min-width:640px)]:order-2 [@media(max-height:500px)_and_(min-width:640px)]:w-auto [@media(max-height:500px)_and_(min-width:640px)]:border-t-0 [@media(max-height:500px)_and_(min-width:640px)]:bg-transparent [@media(max-height:500px)_and_(min-width:640px)]:p-0 [@media(max-height:500px)_and_(min-width:640px)]:gap-2`}
      >
        {onOpenTextInput && (
          <button
            id="open-text-btn"
            type="button"
            onClick={onOpenTextInput}
            title="Open text — paste text, open a file, import a link, or try a sample (Ctrl/Cmd + O)"
            className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 [@media(max-height:500px)]:py-1 rounded-xl border text-xs font-semibold transition-all whitespace-nowrap shrink-0 cursor-pointer shadow-xs ${theme.accentSurface} ${theme.borderClass} ${theme.textPrimary} hover:brightness-95 active:scale-[0.98] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-red-500`}
          >
            <FilePlus2
              className="w-3.5 h-3.5 shrink-0"
              style={{ color: highlightTokens.textHex }}
              aria-hidden="true"
            />
            <span>Open text</span>
          </button>
        )}

        <div className={`flex items-center p-0.5 sm:p-1 rounded-xl border shadow-xs ${theme.switcherTrackClass}`}>
          <button
            id="view-mode-rsvp-btn"
            type="button"
            onClick={() => onToggleViewMode('rsvp')}
            aria-pressed={viewMode === 'rsvp'}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 [@media(max-height:500px)]:py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              viewMode === 'rsvp'
                ? `${highlightTokens.badgeClass} border shadow-xs`
                : `border border-transparent ${theme.textMuted} hover:${theme.textPrimary}`
            }`}
          >
            <Eye className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline [@media(max-height:500px)]:hidden">Word by Word (RSVP)</span>
            <span className="sm:hidden [@media(max-height:500px)]:inline">RSVP</span>
          </button>
          <button
            id="view-mode-flow-btn"
            type="button"
            onClick={() => onToggleViewMode('flow')}
            aria-pressed={viewMode === 'flow'}
            className={`flex items-center gap-1.5 px-2.5 sm:px-3.5 py-1 sm:py-1.5 [@media(max-height:500px)]:py-1 rounded-lg text-xs font-semibold transition-all whitespace-nowrap ${
              viewMode === 'flow'
                ? `${highlightTokens.badgeClass} border shadow-xs`
                : `border border-transparent ${theme.textMuted} hover:${theme.textPrimary}`
            }`}
          >
            <AlignLeft className="w-3.5 h-3.5 shrink-0" />
            <span className="hidden sm:inline [@media(max-height:500px)]:hidden">Full Text Flow</span>
            <span className="sm:hidden [@media(max-height:500px)]:inline">Flow</span>
          </button>
        </div>
      </div>
    </header>
  );
};
