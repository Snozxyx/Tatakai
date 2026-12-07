import type { CustomThemeDefinitions, ThemeCustomization, CardDesign } from './customization';

export type AppThemePresentation = 'tatakai' | 'morpher' | 'cinema';

/** Presentation follows the selected theme's ancestry without another preference. */
export function resolveAppThemePresentation(themeId: string, definitions: CustomThemeDefinitions = {}): AppThemePresentation {
  const visited = new Set<string>();
  let current = themeId;
  while (current && !visited.has(current)) {
    if (current === 'morpher' || current === 'cinema') return current;
    visited.add(current);
    current = definitions[current]?.baseTheme || '';
  }
  return 'tatakai';
}

/** Keep the public landing, standalone account flows and immersive media workspaces independent. */
export function showCinemaChrome(pathname: string, native: boolean): boolean {
  const path = pathname.replace(/^\/adult(?=\/)/, '').replace(/\/$/, '') || '/';
  if (path === '/') return native;
  return !/^\/(?:welcome|download|auth|reset-password|update-password|setup|onboarding|translate|link|maintenance|banned|error|503|smarttv|integration|api)(?:\/|$)/.test(path)
    && !/^\/(?:manga|novel)\/read(?:\/|$)/.test(path)
    && !/^\/x\/[^/]+\/[^/]+\/read(?:\/|$)/.test(path)
    && !/^\/isshoni\/room(?:\/|$)/.test(path);
}

const poster: CardDesign = {
  id: 'morpher:poster', name: 'Morpher card', base: 'overlay',
  style: { width: 172, radius: 12, gap: 4, titleSize: 14, titleWeight: 500, titleLines: 2, aspectRatio: 'poster', borderWidth: 0, metadataSize: 12, padding: 12, shadow: 'none', gradient: .94 },
};

/** Defaults are resolved at read time; selecting Morpher never rewrites another theme. */
export const MORPHER_THEME_DEFAULTS: ThemeCustomization = Object.freeze<ThemeCustomization>({
  targets: {
    desktop: { activeDesign: poster.id, designs: { [poster.id]: poster }, spotlight: { variant: 'classic', height: 340, backgroundBlur: 0, titleSize: 36 } },
    mobile: { activeDesign: poster.id, designs: { [poster.id]: { ...poster, style: { ...poster.style, width: 150 } } }, spotlight: { variant: 'classic', height: 360, backgroundBlur: 0, titleSize: 28 } },
  },
});

/** Reading and playback keep their own full-screen chrome. */
export function showMorpherChrome(pathname: string): boolean {
  const path = pathname.replace(/^\/adult(?=\/)/, '');
  return !/^\/(?:watch|manga\/read|novel\/read|auth|welcome|setup|onboarding|translate|link)(?:\/|$)/.test(path)
    && !/^\/x\/[^/]+\/[^/]+\/(?:watch|read)(?:\/|$)/.test(path)
    && !/^\/isshoni\/room\//.test(path);
}
