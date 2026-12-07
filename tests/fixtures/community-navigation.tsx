import { expect, mock } from 'bun:test';
import React, { act } from 'react';
import { JSDOM } from 'jsdom';

const dom = new JSDOM('<div id="root"></div>', { url: 'http://localhost:8090/community' });
Object.assign(globalThis, { window: dom.window, document: dom.window.document, HTMLElement: dom.window.HTMLElement, Element: dom.window.Element, localStorage: dom.window.localStorage, IS_REACT_ACT_ENVIRONMENT: true });
const empty = () => null;
const passthrough = ({ children }: { children: React.ReactNode }) => <>{children}</>;
let desktop = false, mobileApp = false, phone = false, online = true, morpher = false, fullPage = false;
const auth = { user: null, profile: null };
mock.module('../../src/contexts/AuthContext', () => ({ useAuth: () => auth }));
mock.module('../../src/contexts/ProfilePresentationContext', () => ({ useProfilePresentation: () => ({ fullPage }) }));
mock.module('../../src/contexts/SettingsModalContext', () => ({ useSettingsModal: () => ({ open: false }) }));
mock.module('../../src/hooks/ui/useAppThemePresentation', () => ({ useAppThemePresentation: () => morpher ? 'morpher' : 'tatakai' }));
mock.module('../../src/hooks/ui/useIsNativeApp', () => ({ useIsNativeApp: () => desktop || mobileApp, useIsDesktopApp: () => desktop, useIsMobileApp: () => mobileApp, useIsMacOS: () => false }));
mock.module('../../src/hooks/ui/use-mobile', () => ({ useIsPhone: () => phone }));
mock.module('../../src/hooks/ui/useOnline', () => ({ useOnline: () => online }));
mock.module('../../src/hooks/ui/useTitlebarHidden', () => ({ useTitlebarHidden: () => [false] }));
mock.module('../../src/hooks/ui/useSmartTV', () => ({ useSmartTV: () => ({ isSmartTV: false }) }));
mock.module('../../src/hooks/ui/useDeveloperMode', () => ({ useDeveloperMode: () => ({ enabled: false }) }));
mock.module('../../src/hooks/ui/useClientId', () => ({ useClientId: () => null, setCachedClientId: empty }));
mock.module('../../src/hooks/ui/useUiTranslation', () => ({ useUiTranslation: empty }));
mock.module('../../src/lib/uiI18n', () => ({ default: { t: (key: string) => key } }));
mock.module('../../src/lib/adultMode', () => ({ contentModePath: (path: string) => path }));
const themePresentation = await import('../../src/lib/appThemePresentation');
mock.module('../../src/lib/appThemePresentation', () => ({ ...themePresentation, showMorpherChrome: () => true }));
mock.module('../../src/components/profile/IdentityCosmetics', () => ({ CosmeticAvatar: passthrough, CosmeticName: passthrough }));
mock.module('../../src/components/ui/avatar', () => ({ AvatarImage: empty, AvatarFallback: passthrough }));
mock.module('../../src/components/layout/Sidebar', () => ({ Sidebar: () => <nav data-sidebar data-sidebar-rail="desktop" /> }));
mock.module('../../src/themes/cinema/CinemaChrome', () => ({ CinemaChrome: empty }));
mock.module('../../src/hooks/user/useIncognito', () => ({ useIncognito: () => false }));
mock.module('../../src/lib/discordRpc', () => ({ clearDiscordRpc: empty }));
mock.module('../../src/components/layout/MorpherChrome', () => ({ MorpherChrome: () => <nav data-morpher-chrome /> }));
mock.module('../../src/components/layout/OfflineGate', () => ({ OfflineGate: passthrough }));
for (const [path, name] of [
  ['contexts/ChatDockContext', 'ChatDockProvider'], ['components/ui/confirm-dialog', 'ConfirmProvider'], ['components/community/CommunityRulesGate', 'CommunityRulesGateProvider'],
]) mock.module(`../../src/${path}`, () => ({ [name]: passthrough }));
for (const [path, names] of [
  ['hooks/ui/useTheme', ['useTheme']], ['hooks/api/useAnalytics', ['usePageTracking']], ['hooks/api/usePresence', ['useClientPresence']], ['hooks/auth/useActiveSession', ['useActiveSession']],
  ['hooks/community/useSocialActivity', ['useSocialPresencePublisher']], ['hooks/api/useEngagementTracking', ['useEngagementTracking']], ['core/update/mobile-update', ['useMobileUpdateOrchestrator']],
  ['lib/reader/progressOutbox', ['flushReadingProgress']], ['lib/localStorage', ['getLocalTorrentSessionHistory', 'getLocalTorrentSessionHistoryEnabled']],
  ['components/community/messages/ChatDock', ['ChatDock']], ['components/ui/ReviewPopup', ['ReviewPopup']], ['components/ui/toaster', ['Toaster']], ['components/ui/sonner', ['Toaster']],
  ['components/layout/Footer', ['Footer']], ['components/layout/Background', ['Background']], ['components/layout/TitleBar', ['TitleBar']], ['components/layout/MobileNav', ['MobileNav']],
  ['components/layout/OfflineBanner', ['OfflineBanner']], ['components/layout/V6AnnouncementPopup', ['V6AnnouncementPopup']], ['components/layout/UpdateChangelogSheet', ['UpdateChangelogSheet']],
  ['components/effects/BadgeReward', ['BadgeReward']], ['components/layout/PopupDisplay', ['PopupDisplay']], ['components/debug/LogViewer', ['LogViewer']], ['components/debug/DevConsole', ['DevConsole']],
  ['routes/AppRoutes', ['GlobalListeners', 'DeepLinkHandler']], ['components/mobile/MobileDeepLinkBridge', ['MobileDeepLinkBridge']], ['components/mobile/MobileBackHandler', ['MobileBackHandler']],
  ['components/mobile/MobilePullToRefresh', ['MobilePullToRefresh']], ['components/mobile/MobileUpdateBanner', ['MobileUpdateBanner']], ['components/layout/EasterEggs', ['EasterEggs']],
  ['components/effects/Celebrate', ['CelebrationHost']], ['components/modals/MagnetAlignmentModal', ['MagnetAlignmentModal']], ['components/media/MediaQuickPeek', ['MediaQuickPeekHost']],
  ['contexts/IdleReclaimProvider', ['IdleReclaimProvider']], ['components/auth/EmailProofBanner', ['EmailProofBanner']],
] as [string, string[]][]) mock.module(`../../src/${path}`, () => Object.fromEntries(names.map(name => [name, empty])));

const { createRoot } = await import('react-dom/client');
const { MemoryRouter, useLocation, useNavigate } = await import('react-router-dom');
const { default: MainLayout } = await import('../../src/layouts/MainLayout');
let navigate: ReturnType<typeof useNavigate>;
function Fixture() {
  navigate = useNavigate();
  const location = useLocation();
  return <MainLayout><div data-route={location.pathname} /></MainLayout>;
}
const root = createRoot(document.getElementById('root')!);
let routerKey = 0, initialRoute = '/community';
const render = () => act(async () => root.render(<MemoryRouter key={routerKey} initialEntries={[initialRoute]} future={{ v7_startTransition: true, v7_relativeSplatPath: true }}><Fixture /></MemoryRouter>));
const go = (path: string | number) => act(async () => typeof path === 'number' ? navigate(path) : navigate(path));
const assertRail = (section: string | null) => {
  expect(document.querySelectorAll('[data-sidebar]')).toHaveLength(section ? 1 : 0);
  if (section) expect(document.querySelector('[data-sidebar-rail="community"]')).not.toBeNull();
  expect(document.querySelector('[data-main-layout]')?.getAttribute('data-has-sidebar')).toBe(String(Boolean(section)));
  expect(document.querySelector('[data-main-layout]')?.className.includes('md:pl-[var(--sidebar-width)]')).toBe(Boolean(section));
};
try {
  await render();
  const rail = document.querySelector('[data-sidebar]');
  assertRail('community');
  const click = (label: string) => act(async () => document.querySelector<HTMLButtonElement>(`[aria-label="${label}"]`)!.click());
  await click('app.playlists_77b69f32');
  expect(document.querySelector('[data-route]')?.getAttribute('data-route')).toBe('/playlists');
  expect(document.querySelector('[aria-label="app.playlists_77b69f32"]')?.getAttribute('aria-current')).toBe('page');
  assertRail('playlists');
  expect(document.querySelector('[data-sidebar]')).toBe(rail);
  for (const [path, label] of [
    ['/playlist/list-1', 'app.playlists_77b69f32'], ['/p/share-1', 'app.playlists_77b69f32'],
    ['/tierlists', 'app.tier_lists_86752701'], ['/tierlists/edit/list-1', 'app.tier_lists_86752701'], ['/tierlist/share-1', 'app.tier_lists_86752701'],
    ['/isshoni', 'app.watch_together_195732a6'], ['/isshoni/room/room-1', 'app.watch_together_195732a6'],
    ['/community/bookmarks', 'app.bookmarks_ca3cddd2'], ['/community/c/anime/settings', 'app.community_bfd58ee3'], ['/community/forum/post-1', 'app.community_bfd58ee3'],
  ]) {
    await go(path); assertRail('community'); expect(document.querySelector('[data-sidebar]')).toBe(rail);
    expect(document.querySelectorAll('[data-sidebar] [aria-current="page"]')).toHaveLength(1);
    expect(document.querySelector(`[aria-label="${label}"]`)?.getAttribute('aria-current')).toBe('page');
  }
  await click('app.bookmarks_ca3cddd2');
  expect(document.querySelector('[aria-label="app.bookmarks_ca3cddd2"]')?.getAttribute('aria-current')).toBe('page');
  await go(-1); assertRail('community'); await go(1); assertRail('community');
  await click('app.home_70f8bb9a'); assertRail(null);
  await go(-1); assertRail('community');
  await go('/search'); expect(document.querySelectorAll('[data-sidebar-rail="desktop"]')).toHaveLength(1);
  initialRoute = '/playlists'; routerKey += 1; await render(); assertRail('playlists');
  desktop = true; await render(); assertRail('community');
  desktop = false; mobileApp = true; phone = false; await render(); assertRail('community');
  phone = true; await render(); assertRail(null);
  phone = false; online = false; await render(); assertRail(null);
  online = true; morpher = true; await render(); assertRail(null); expect(document.querySelector('[data-morpher-chrome]')).not.toBeNull();
  morpher = false; fullPage = true; await render(); assertRail(null);
} finally { await act(async () => root.unmount()); dom.window.close(); }
console.log('COMMUNITY_NAVIGATION_OK');
