import { useSyncExternalStore } from 'react';
import { getCustomThemeSnapshot, subscribeCustomThemes } from '@/lib/customThemeRegistry';
import { resolveAppThemePresentation } from '@/lib/appThemePresentation';
import { useCustomizationScope } from './useCustomization';

/** The scope also resolves local appearance previews and inherited custom themes. */
export function useAppThemePresentation() {
  const { themeId, target } = useCustomizationScope();
  const custom = useSyncExternalStore(subscribeCustomThemes, getCustomThemeSnapshot, getCustomThemeSnapshot);
  return target === 'tv' ? 'tatakai' : resolveAppThemePresentation(themeId, custom.definitions);
}
