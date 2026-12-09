import { ReaderSettings } from '../../types';
import { ThemeConfig, HIGHLIGHT_COLORS } from '../../utils/themeStyles';

export type HighlightThemeConfig = (typeof HIGHLIGHT_COLORS)[keyof typeof HIGHLIGHT_COLORS];

export interface SettingsSectionSharedProps {
  settings: ReaderSettings;
  onUpdateSettings: (updater: Partial<ReaderSettings>) => void;
  theme: ThemeConfig;
  highlight: HighlightThemeConfig;
  rowSurfaceClass: string;
  inputFieldClass: string;
}
