import React from 'react';
import { Globe, Headphones } from 'lucide-react';
import { UseTtsSettingsReturn } from '../../hooks/useTtsSettings';
import { speechNarrator } from '../../utils/speechNarration';
import { SettingItemId } from '../../utils/settingsCatalog';
import { EnglishTtsPanel } from './EnglishTtsPanel';
import { FarsiTtsPanel } from './FarsiTtsPanel';
import { SettingsSectionSharedProps } from './types';

export type AudioSettingId = 'metronome' | 'voice-narration';

export function isAudioSettingId(id: SettingItemId): id is AudioSettingId {
  return id === 'metronome' || id === 'voice-narration';
}

interface AudioSettingItemProps extends SettingsSectionSharedProps {
  itemId: AudioSettingId;
  isFarsiContent: boolean;
  tts: UseTtsSettingsReturn;
}

export const AudioSettingItem: React.FC<AudioSettingItemProps> = ({
  itemId,
  settings,
  onUpdateSettings,
  theme,
  rowSurfaceClass,
  inputFieldClass,
  isFarsiContent,
  tts,
}) => {
  switch (itemId) {
    case 'metronome':
      return (
        <label
          htmlFor="toggle-metronome-sound"
          className={`flex items-center justify-between gap-3 p-3.5 ${rowSurfaceClass} cursor-pointer`}
        >
          <div>
            <div className={`text-xs font-semibold ${theme.textPrimary}`}>
              Rhythmic Focus Metronome
            </div>
            <div className={`text-[11px] ${theme.textMuted}`}>
              Subtle wooden tick on each beat to anchor reading rhythm
            </div>
          </div>
          <input
            id="toggle-metronome-sound"
            type="checkbox"
            checked={settings.metronomeSound}
            onChange={(e) => onUpdateSettings({ metronomeSound: e.target.checked })}
            className="w-4 h-4 rounded accent-red-500 cursor-pointer shrink-0"
          />
        </label>
      );

    case 'voice-narration':
      return (
        <div className="space-y-3">
          <div className="flex items-center justify-between text-xs">
            <span className={`font-semibold ${theme.textPrimary}`}>
              Audio Narration (Web Speech API)
            </span>
            <span
              className={`text-[11px] font-medium ${
                tts.isSpeechSupported ? 'text-emerald-500' : 'text-amber-500'
              }`}
            >
              {tts.isSpeechSupported ? 'Browser speech ready' : 'Not supported in this browser'}
            </span>
          </div>

          <div
            className={`p-3.5 rounded-xl border transition-all ${
              settings.speechNarration
                ? 'border-red-500/40 bg-red-500/5'
                : `${theme.borderClass} ${theme.accentSurface}`
            }`}
          >
            <div className="flex items-center justify-between gap-3">
              <div className="flex items-center gap-2.5">
                <div
                  className={`p-2 rounded-lg shrink-0 ${
                    settings.speechNarration
                      ? 'bg-red-500 text-white'
                      : `${theme.inputBg} ${theme.textMuted}`
                  }`}
                >
                  <Headphones className="w-4 h-4" />
                </div>
                <div>
                  <div className={`text-xs font-semibold ${theme.textPrimary}`}>
                    Voice-Over Narration
                  </div>
                  <div className={`text-[11px] ${theme.textMuted}`}>
                    Reads words aloud in sync with visual RSVP playback
                  </div>
                </div>
              </div>

              <input
                id="toggle-voice-narration"
                type="checkbox"
                disabled={!tts.isSpeechSupported}
                checked={settings.speechNarration}
                onChange={(e) => onUpdateSettings({ speechNarration: e.target.checked })}
                className="w-4 h-4 rounded accent-red-500 cursor-pointer disabled:opacity-40 shrink-0"
              />
            </div>

            {settings.speechNarration && (
              <div className={`mt-4 pt-3.5 border-t ${theme.borderClass} space-y-4`}>
                {/* TTS Language Mode */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-[11px]">
                    <span className={`font-semibold ${theme.textMuted} flex items-center gap-1.5`}>
                      <Globe className="w-3.5 h-3.5 text-blue-500" />
                      TTS Language Mode
                    </span>
                    <span className={`text-[11px] ${theme.textMuted}`}>
                      Auto-detected: {isFarsiContent ? 'Farsi' : 'English'}
                    </span>
                  </div>

                  <div className={`grid grid-cols-2 p-1 rounded-xl border ${theme.borderClass} ${theme.inputBg} gap-1`}>
                    <button
                      type="button"
                      onClick={() => tts.setSelectedTtsLang('english')}
                      className={`py-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        tts.selectedTtsLang === 'english'
                          ? 'bg-blue-600 text-white shadow-xs'
                          : `${theme.textMuted} hover:${theme.textPrimary}`
                      }`}
                    >
                      English TTS
                    </button>
                    <button
                      type="button"
                      onClick={() => tts.setSelectedTtsLang('farsi')}
                      className={`py-1.5 px-3 rounded-lg text-xs font-semibold whitespace-nowrap transition-all cursor-pointer ${
                        tts.selectedTtsLang === 'farsi'
                          ? 'bg-red-600 text-white shadow-xs'
                          : `${theme.textMuted} hover:${theme.textPrimary}`
                      }`}
                    >
                      Farsi TTS (فارسی)
                    </button>
                  </div>
                </div>

                {/* ENGLISH TTS SETTINGS */}
                {tts.selectedTtsLang === 'english' && (
                  <EnglishTtsPanel
                    settings={settings}
                    onUpdateSettings={onUpdateSettings}
                    theme={theme}
                    inputFieldClass={inputFieldClass}
                    tts={tts}
                  />
                )}

                {/* FARSI TTS SETTINGS */}
                {tts.selectedTtsLang === 'farsi' && (
                  <FarsiTtsPanel
                    settings={settings}
                    onUpdateSettings={onUpdateSettings}
                    theme={theme}
                    inputFieldClass={inputFieldClass}
                    tts={tts}
                  />
                )}

                {/* RSVP Speed Synchronization Readout */}
                <div className={`pt-3 border-t ${theme.borderClass} space-y-1`}>
                  <div className="flex items-center justify-between text-xs">
                    <span className={`font-semibold ${theme.textPrimary}`}>RSVP Synchronization</span>
                    <span className="font-mono tabular-nums font-semibold text-red-500">
                      {settings.wpm} WPM ({speechNarrator.computeSpeechRate(settings.wpm, settings.speechRateMultiplier)}x rate)
                    </span>
                  </div>
                  <p className={`text-[11px] ${theme.textMuted} leading-relaxed`}>
                    Speech synthesis speed automatically tracks your RSVP WPM, locking vocal word boundaries to the center visual highlight.
                  </p>
                </div>
              </div>
            )}
          </div>
        </div>
      );
  }
};
