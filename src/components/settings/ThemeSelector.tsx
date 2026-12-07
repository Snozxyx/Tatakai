import uiI18n from '@/lib/uiI18n';
import { useUiTranslation } from '@/hooks/ui/useUiTranslation';
import { resolveThemePalette, useTheme, type ThemeId } from '@/hooks/ui/useTheme';
import type { CustomThemeDefinitions, ThemeCustomization } from '@/lib/customization';
import { SettingsSection } from '@/components/settings/SettingsPrimitives';
import { Check, Palette, Sparkles, PanelsTopLeft, Film } from 'lucide-react';
import { motion } from 'framer-motion';
import { useMotionPreference } from '@/hooks/ui/useMotionPreference';
import { useAppThemePresentation } from '@/hooks/ui/useAppThemePresentation';
import { resolveAppThemePresentation } from '@/lib/appThemePresentation';

/**
 * The swatch for a theme, built from the values `applyTheme` actually writes to
 * the document.
 *
 * These used to be the Tailwind class string in `THEME_INFO[t].gradient`, which
 * had two problems. `tailwind.config.ts` sets `colors.orange` to a single theme
 * colour, which replaces the whole default scale — so the `to-orange-500` stop
 * in solar and the `from-orange-500` stop in caffeine emitted no CSS and those
 * two previews faded out into nothing. And a hand-written gradient is free to
 * disagree with the theme it is previewing; reading the resolved palette (built-in
 * OR extension-contributed) means it can't.
 */
function swatchGradient(t: ThemeId, definitions?: CustomThemeDefinitions, overrides?: Record<string, ThemeCustomization | null>): string {
  const c = resolveThemePalette(t, overrides?.[t]?.palette, definitions);
  return `linear-gradient(135deg, hsl(${c.primary}) 0%, hsl(${c.secondary}) 55%, hsl(${c.accent}) 100%)`;
}

export interface ThemeSelectorProps { selectedTheme?: ThemeId; onSelectTheme?: (theme: ThemeId) => void; customThemes?: CustomThemeDefinitions; draftOverrides?: Record<string, ThemeCustomization | null>; target?: 'desktop' | 'mobile' | 'tv' }
export function ThemeSelector({ selectedTheme, onSelectTheme, customThemes, draftOverrides, target }: ThemeSelectorProps = {}) {
  useUiTranslation();
  const reduced = useMotionPreference();
  const morpher = useAppThemePresentation() === 'morpher';
  const { theme, setTheme, themes: savedThemes, themeInfo: savedInfo } = useTheme();
  const themeInfo = { ...savedInfo };
  const themes = [...savedThemes.filter(id => !customThemes || !Object.prototype.hasOwnProperty.call(customThemes, id) || !!customThemes[id])];
  for (const [id, definition] of Object.entries(customThemes || {})) if (definition) {
    if (!themes.includes(id)) themes.push(id);
    const colors = resolveThemePalette(id, draftOverrides?.[id]?.palette, customThemes);
    themeInfo[id] = { name: definition.name, description: '', icon: '🎨', category: colors.isLight ? 'light' : 'dark', gradient: '' };
  }

  const availableThemes = themes.filter(id => target !== 'tv' || resolveAppThemePresentation(id, customThemes) === 'tatakai');
  const darkThemes = availableThemes.filter(t => themeInfo[t]?.category === 'dark');
  const lightThemes = availableThemes.filter(t => themeInfo[t]?.category === 'light');

  const renderThemeGrid = (themeList: typeof themes, startIndex: number = 0) => (
    <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5 gap-4">
      {themeList.map((t, index) => {
        const info = themeInfo[t];
        const isActive = (selectedTheme ?? theme) === t;
        const gradient = swatchGradient(t, customThemes, draftOverrides);

        return (
          <motion.button
            key={t}
            type="button"
            aria-pressed={isActive}
            initial={reduced || morpher || t === 'morpher' ? false : { opacity: 0, y: 20 }}
            animate={{ opacity: 1, y: 0 }}
            transition={{ duration: reduced ? 0 : .25, delay: reduced || morpher || t === 'morpher' ? 0 : (startIndex + index) * 0.05 }}
            onClick={() => (onSelectTheme || setTheme)(t)}
            className={`relative p-3 rounded-2xl border-2 transition-all duration-300 text-left group overflow-hidden ${isActive
                ? 'border-primary bg-primary/10 ring-2 ring-primary/30'
                : 'border-border/50 hover:border-primary/50 bg-muted/30 hover:bg-muted/50'}`}
          >
            {/* Animated background on hover */}
            <div
              className="absolute inset-0 opacity-0 group-hover:opacity-20 transition-opacity duration-500"
              style={{ background: gradient }}
            />

            {/* Theme icon */}
            <div className="text-2xl mb-2">{t === 'cinema' ? <Film className="size-6" aria-hidden="true" /> : t === 'morpher' ? <PanelsTopLeft className="size-6" aria-hidden="true" /> : info.icon}</div>

            {/* Color Preview */}
            <div
              className="w-full h-12 rounded-xl mb-3 border border-white/10 shadow-lg group-hover:shadow-xl transition-shadow relative overflow-hidden"
              style={{ background: t === 'cinema' ? '#0a0a0a' : t === 'morpher' ? '#1d1e20' : gradient }}
            >
              {t === 'morpher' && <div className="morpher-poster-preview" aria-hidden="true"><span /><span /><span /><span /><span /></div>}
              {t === 'cinema' && <div className="cinema-theme-swatch" aria-hidden="true"><span /><span /><span /><span /><span /></div>}
              {isActive && t !== 'morpher' && t !== 'cinema' && (
                <div className="absolute inset-0 flex items-center justify-center bg-black/20">
                  <Sparkles className="w-5 h-5 text-white animate-pulse" />
                </div>
              )}
            </div>

            {/* Theme Info */}
            <div className="relative z-10">
              <div className="flex items-center justify-between mb-1">
                <h3 className="font-medium text-sm">{info.name}</h3>
                {isActive && (
                  <div className="w-5 h-5 rounded-full bg-primary flex items-center justify-center">
                    <Check className="w-3 h-3 text-primary-foreground" />
                  </div>
                )}
              </div>
              <p className="text-[10px] text-muted-foreground line-clamp-2 leading-tight">
                {info.description}
              </p>
            </div>
          </motion.button>
        );
      })}
    </div>
  );

  return (
    <SettingsSection
      icon={Palette}
      title={uiI18n.t('app.appearance_41def7a0')}
      description={uiI18n.t('app.choose_your_visual_theme_i18n_value_0_available_0caa637c', { value0: themes.length })}
    >
      <div className="mb-8">
        <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4 flex items-center gap-2">
          <span className="text-lg">🌙</span> {uiI18n.t('app.dark_themes_388c5f0e')}
        </h3>
        {renderThemeGrid(darkThemes, 0)}
      </div>

      {lightThemes.length > 0 && (
        <div>
          <h3 className="text-sm font-semibold text-muted-foreground uppercase tracking-wider mb-4 flex items-center gap-2">
            <span className="text-lg">☀️</span> {uiI18n.t('app.light_themes_8ebfbbc8')}
          </h3>
          {renderThemeGrid(lightThemes, darkThemes.length)}
        </div>
      )}
    </SettingsSection>
  );
}
