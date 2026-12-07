import { mock } from 'bun:test';
import assert from 'node:assert/strict';
import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { JSDOM } from 'jsdom';
import type { LogoChoice } from '../../src/lib/customization';
import { diffCustomizationValue } from '../../src/lib/customizationDraft';

const dom = new JSDOM('<div id="root"></div>', { url: 'https://tatakai.test/' });
for (const [key, value] of Object.entries({ window: dom.window, document: dom.window.document, localStorage: dom.window.localStorage, CustomEvent: dom.window.CustomEvent, MutationObserver: dom.window.MutationObserver, IS_REACT_ACT_ENVIRONMENT: true })) {
  Object.defineProperty(globalThis, key, { value, configurable: true, writable: true });
}
process.env.BASE_URL = './'; // Match Electron's relative asset URLs.
const storageKey = 'tatakai_customization_v1:guest';
localStorage.setItem(storageKey, JSON.stringify({ version: 1, themes: {
  midnight: { targets: { mobile: { activeDesign: 'phone' } } },
  'cherry-blossom': { logo: 'legacy' },
} }));
let theme = 'midnight';
const palette = { background: '240 10% 4%', foreground: '0 0% 98%', primary: '340 82% 65%' };
mock.module('../../src/contexts/AuthContext', () => ({ useAuth: () => ({ user: null }) }));
mock.module('../../src/integrations/supabase/client', () => ({ supabase: {} }));
mock.module('../../src/hooks/ui/useTheme', () => ({
  useTheme: () => ({ theme, themeInfo: {}, reduceMotion: false, highContrast: false }),
  resolveColors: (id: string, definitions: any) => ({ isLight: (definitions?.[id]?.baseTheme || id) === 'light-minimal' }),
  resolveThemePalette: () => palette,
  applyThemePalette() {},
}));
mock.module('../../src/hooks/ui/use-mobile', () => ({ useIsMobile: () => false }));
mock.module('../../src/core/tv/device', () => ({ isTV: () => false }));
mock.module('../../src/core/tv/appearance', () => ({ useTVAppearance: () => ({ appearance: { theme }, reduced: false }) }));
mock.module('../../src/lib/desktopBackdrop', () => ({ useDesktopBackdrop: () => ({ selection: null, capabilities: null }) }));
mock.module('../../src/lib/adultBranding', () => ({ adultBrandLogo: (light: boolean) => light ? '/adult-light.png' : '/adult-dark.png' }));
mock.module('../../src/components/layout/AppThemeBackground', () => ({ AppThemeBackgroundProvider: ({ children }: any) => children }));
mock.module('../../src/components/layout/CanvasReadability', () => ({ CanvasReadability: () => null }));

const { useCustomization } = await import('../../src/hooks/ui/useCustomization');
const { requestAdultMode, confirmAdultMode, disableAdultMode } = await import('../../src/lib/adultMode');
const { BrandLogo } = await import('../../src/components/layout/BrandLogo');
const { BrandRuntimeProvider } = await import('../../src/components/layout/AppBranding');
const { brandLogoSource } = await import('../../src/lib/branding');
let store: ReturnType<typeof useCustomization>;
function Logos() {
  store = useCustomization();
  return <>
    <BrandLogo id="committed" />
    {(['auto', 'light', 'dark', 'monochrome', 'legacy'] as LogoChoice[]).map(choice => <BrandLogo key={choice} id={`preview-${choice}`} theme={theme} choice={choice} />)}
    <BrandLogo id="custom-light" theme="custom:paper" choice="auto" customThemes={{ 'custom:paper': { name: 'Paper', baseTheme: 'light-minimal' } }} />
  </>;
}
let root = createRoot(document.getElementById('root')!);
const render = () => act(async () => root.render(<BrandRuntimeProvider><Logos /></BrandRuntimeProvider>));
const source = (id: string) => document.getElementById(id)!.getAttribute('src');
const favicon = () => document.querySelector('link[rel="icon"]')!.getAttribute('href');
const save = (choice: LogoChoice) => act(async () => {
  const before = store.settings;
  const after = { ...before, themes: { ...before.themes, [theme]: { ...before.themes[theme], logo: choice } } };
  await store.savePatch(diffCustomizationValue(before, after) as any);
});
const verifyExplicitPreviews = () => {
  const sources = ['light', 'dark', 'monochrome', 'legacy'].map(variant => {
    const expected = brandLogoSource(variant as Exclude<LogoChoice, 'auto'>);
    assert.equal(source(`preview-${variant}`), expected);
    return expected;
  });
  assert.equal(new Set(sources).size, 4);
};
try {
  await render();
  verifyExplicitPreviews();
  assert.equal(source('committed'), './assets/branding/dark.png');
  assert.equal(favicon(), source('committed'));
  assert.equal(source('preview-auto'), brandLogoSource('dark'));
  assert.equal(source('custom-light'), brandLogoSource('light'));

  const beforeModeChange = localStorage.getItem(storageKey);
  await act(async () => { requestAdultMode(); confirmAdultMode(); });
  verifyExplicitPreviews();
  assert.equal(source('committed'), '/adult-dark.png');
  assert.equal(source('preview-auto'), '/adult-dark.png');
  assert.equal(source('custom-light'), '/adult-light.png');
  assert.equal(favicon(), source('committed'));
  assert.equal(localStorage.getItem(storageKey), beforeModeChange);

  for (const choice of ['legacy', 'light', 'monochrome', 'dark'] as const) {
    await save(choice);
    assert.equal(source('committed'), brandLogoSource(choice));
    assert.equal(favicon(), source('committed'));
    assert.equal(JSON.parse(localStorage.getItem(storageKey)!).themes.midnight.logo, choice);
    assert.equal(store.settings.themes.midnight?.targets?.mobile?.activeDesign, 'phone');
    assert.equal(store.settings.themes['cherry-blossom']?.logo, 'legacy');
    assert.equal(source('preview-auto'), '/adult-dark.png');
    await act(async () => disableAdultMode());
    assert.equal(source('committed'), brandLogoSource(choice));
    assert.equal(favicon(), source('committed'));
    await act(async () => { requestAdultMode(); confirmAdultMode(); });
    assert.equal(source('committed'), brandLogoSource(choice));
    assert.equal(favicon(), source('committed'));
  }
  // Dark and Auto resolve to the same variant, but their adult favicon differs.
  await save('auto');
  assert.equal(source('committed'), '/adult-dark.png');
  assert.equal(favicon(), source('committed'));
  theme = 'light-minimal'; await render();
  assert.equal(source('committed'), '/adult-light.png');
  assert.equal(favicon(), source('committed'));
  theme = 'midnight'; await render(); await save('legacy');

  await act(async () => root.unmount());
  await act(async () => window.dispatchEvent(new dom.window.StorageEvent('storage', { key: storageKey })));
  root = createRoot(document.getElementById('root')!);
  await render();
  assert.equal(source('committed'), brandLogoSource('legacy'));
  assert.equal(favicon(), source('committed'));
  verifyExplicitPreviews();
} finally {
  await act(async () => root.unmount());
  disableAdultMode();
  dom.window.close();
}
console.log('BRAND_LOGO_PREVIEW_SAVE_MODE_RELOAD_OK');
