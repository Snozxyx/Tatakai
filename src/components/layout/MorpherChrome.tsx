import { useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { Menu, Search, User, Settings, LogOut, Shield, BookOpen, Film, Library, ListVideo, Layers, Camera, Sparkles, BarChart3, Bell, MessageCircle, Puzzle, Languages, Download, Activity, Home, MoreHorizontal } from 'lucide-react';
import { BrandLogo } from '@/components/branding/BrandLogo';
import { HeaderSocialActions } from './HeaderSocialActions';
import { CosmeticAvatar } from '@/components/profile/IdentityCosmetics';
import { AvatarImage, AvatarFallback } from '@/components/ui/avatar';
import { Sheet, SheetContent, SheetTitle, SheetDescription } from '@/components/ui/sheet';
import { DropdownMenu, DropdownMenuTrigger, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator } from '@/components/ui/dropdown-menu';
import { useAuth } from '@/contexts/AuthContext';
import { useSettingsModal } from '@/contexts/SettingsModalContext';
import { useIsDesktopApp } from '@/hooks/ui/useIsNativeApp';
import { useSidebarPreferences, sidebarRailItems, sidebarOverflowItems, sidebarItemLabel, type SidebarRouteItem } from '@/lib/sidebarCustomization';
import { sidebarIcon } from './sidebarIcons';
import { openSidebarLink } from '@/lib/sidebarLinks';
import { contentModePath, getAdultMode } from '@/lib/adultMode';
import { useAdultModeExit } from '@/components/content/adultModeExit';
import { openGlobalSearch } from '@/lib/globalSearchEvents';
import { triggerHaptic } from '@/lib/haptics';

const additionalSections = [
  { path: '/image-search', key: 'header.searchByImage', fallback: 'Search by image', icon: Camera },
  { path: '/browse', key: 'nav.anime', fallback: 'Anime', icon: Film },
  { path: '/watchlist', key: 'nav.watchlist', fallback: 'Watchlist', icon: BookOpen },
  { path: '/collections', key: 'nav.collections', fallback: 'Collections', icon: Library },
  { path: '/playlists', key: 'nav.playlists', fallback: 'Playlists', icon: ListVideo },
  { path: '/tierlists', key: 'nav.tierLists', fallback: 'Tier lists', icon: Layers },
  { path: '/recommendations', key: 'nav.recommendations', fallback: 'Recommendations', icon: Sparkles },
  { path: '/stats', key: 'nav.stats', fallback: 'Statistics', icon: BarChart3 },
  { path: '/notifications', key: 'nav.notifications', fallback: 'Notifications', icon: Bell },
  { path: '/messages', key: 'nav.messages', fallback: 'Messages', icon: MessageCircle },
  { path: '/extensions', key: 'nav.extensions', fallback: 'Extensions', icon: Puzzle },
  { path: '/isshoni', key: 'nav.watchTogether', fallback: 'Watch together', icon: ListVideo },
  { path: '/translate', key: 'nav.translate', fallback: 'Yomi', icon: Languages },
  { path: '/download', key: 'nav.downloadApp', fallback: 'Download app', icon: Download },
  { path: '/offline', key: 'nav.downloads', fallback: 'Downloads', icon: Download },
  { path: '/status', key: 'nav.status', fallback: 'Service status', icon: Activity },
];

function subscribeDesktopNavigation(notify: () => void) {
  const query = window.matchMedia('(min-width: 1024px)');
  query.addEventListener('change', notify);
  return () => query.removeEventListener('change', notify);
}
const readDesktopNavigation = () => typeof window !== 'undefined' && window.matchMedia('(min-width: 1024px)').matches;

/** One navigation shell. Existing route registries and user shortcuts supply its rows. */
export function MorpherChrome() {
  const { t } = useTranslation();
  const { user, profile, isAdmin, isModerator, isBanned, signOut } = useAuth();
  const { openSettings } = useSettingsModal();
  const leaveAdultMode = useAdultModeExit();
  const { preferences } = useSidebarPreferences();
  const desktop = useIsDesktopApp();
  const location = useLocation();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const desktopNavigation = useSyncExternalStore(subscribeDesktopNavigation, readDesktopNavigation, () => false);
  const navigationTrigger = useRef<HTMLElement | null>(null);
  useEffect(() => { setMenuOpen(false); }, [location.key]);
  useEffect(() => { if (desktopNavigation) setMenuOpen(false); }, [desktopNavigation]);
  const rail = sidebarRailItems(preferences, desktop);
  const overflow = sidebarOverflowItems(preferences, desktop);
  const known = new Set([...rail, ...overflow].map(item => contentModePath(item.path, 'sfw')));
  const profilePath = profile?.username ? `/@${profile.username}` : '/profile';
  const currentPath = contentModePath(location.pathname, 'sfw');
  const active = (path: string) => currentPath === path || (path !== '/' && currentPath.startsWith(path + '/'));
  const go = (path: string) => { triggerHaptic('navigate'); setMenuOpen(false); navigate(contentModePath(path)); };
  const openItem = (item: SidebarRouteItem) => { setMenuOpen(false); openSidebarLink(item, path => navigate(contentModePath(path))); };
  const settings = () => { triggerHaptic('open'); setMenuOpen(false); openSettings(); };
  const search = () => { triggerHaptic('open'); setMenuOpen(false); openGlobalSearch(); };
  const logOut = async () => { setMenuOpen(false); await signOut(); navigate('/auth'); };
  const openNavigation = (event: React.MouseEvent<HTMLElement>) => {
    triggerHaptic('open');
    navigationTrigger.current = event.currentTarget;
    if (desktopNavigation) setExpanded(value => !value);
    else setMenuOpen(true);
  };
  const renderRows = (items: SidebarRouteItem[]) => items.map(item => {
    const Icon = sidebarIcon(item.id);
    const label = sidebarItemLabel(item, t);
    return <button key={item.id} type="button" className="morpher-nav-row" aria-label={label} title={label} aria-current={active(contentModePath(item.path, 'sfw')) ? 'page' : undefined} onClick={() => openItem(item)}><Icon aria-hidden="true" /><span>{label}</span></button>;
  });
  const navigation = <>
    <section className="morpher-nav-group"><h2 className="morpher-nav-group-title">{t('morpher.browse')}</h2>{renderRows(rail)}</section>
    <section className="morpher-nav-group"><h2 className="morpher-nav-group-title">{t('morpher.moreSections')}</h2>{renderRows(overflow)}
      {additionalSections.filter(item => !known.has(item.path)).map(item => <button key={item.path} type="button" className="morpher-nav-row" aria-label={t(item.key, { defaultValue: item.fallback })} title={t(item.key, { defaultValue: item.fallback })} aria-current={active(item.path) ? 'page' : undefined} onClick={() => go(item.path)}><item.icon aria-hidden="true" /><span>{t(item.key, { defaultValue: item.fallback })}</span></button>)}
    </section>
    <section className="morpher-nav-group"><h2 className="morpher-nav-group-title">{t('morpher.account')}</h2>
      <button type="button" className="morpher-nav-row" onClick={() => go(user ? profilePath : '/auth')}><User aria-hidden="true" /><span>{t(user ? 'nav.profile' : 'header.signIn')}</span></button>
      <button type="button" className="morpher-nav-row" onClick={settings}><Settings aria-hidden="true" /><span>{t('nav.settings')}</span></button>
      {(isAdmin || isModerator) && <button type="button" className="morpher-nav-row" onClick={() => go('/admin')}><Shield aria-hidden="true" /><span>{t('header.adminPanel')}</span></button>}
      {getAdultMode() === 'adult' && <button type="button" className="morpher-nav-row" onClick={() => leaveAdultMode()}><LogOut aria-hidden="true" /><span>{t('morpher.exitAdult')}</span></button>}
    </section>
  </>;

  return <Sheet open={menuOpen} onOpenChange={setMenuOpen}>
    <header className="morpher-app-header" data-morpher-chrome>
      <div className="morpher-header-inner">
        <div className="morpher-brand-group">
          <button type="button" className="morpher-icon-button" aria-label={t('morpher.openNavigation')} aria-expanded={desktopNavigation ? expanded : menuOpen} aria-controls={desktopNavigation ? 'morpher-desktop-navigation' : 'morpher-navigation-drawer'} onClick={openNavigation}><Menu aria-hidden="true" /></button>
          <Link to="/" className="morpher-brand"><BrandLogo alt="" aria-hidden="true" /><span>Tatakai</span></Link>
        </div>
        <button id="morpher-search-trigger" type="button" className="morpher-search-trigger" onClick={search} aria-label={t('header.searchAria')}><Search aria-hidden="true" /><span>{t('nav.search')}</span><kbd aria-hidden="true">Ctrl K</kbd></button>
        <div className="morpher-header-actions">
          <button type="button" className="morpher-icon-button morpher-mobile-search" onClick={search} aria-label={t('header.searchAria')}><Search aria-hidden="true" /></button>
          {user && !isBanned && <div className="morpher-social-actions"><HeaderSocialActions /></div>}
          {user && !isBanned ? <DropdownMenu>
            <DropdownMenuTrigger asChild><button type="button" className="morpher-icon-button" aria-label={t('migration.profileMenu')}><CosmeticAvatar userId={profile?.user_id} className="h-8 w-8"><AvatarImage src={profile?.avatar_url || undefined} alt="" /><AvatarFallback>{profile?.display_name?.[0] || 'U'}</AvatarFallback></CosmeticAvatar></button></DropdownMenuTrigger>
            <DropdownMenuContent align="end">
              <DropdownMenuItem onClick={() => go(profilePath)}><User className="mr-2 size-4" />{t('nav.profile')}</DropdownMenuItem>
              <DropdownMenuItem onClick={settings}><Settings className="mr-2 size-4" />{t('nav.settings')}</DropdownMenuItem>
              {(isAdmin || isModerator) && <DropdownMenuItem onClick={() => go('/admin')}><Shield className="mr-2 size-4" />{t('header.adminPanel')}</DropdownMenuItem>}
              <DropdownMenuSeparator /><DropdownMenuItem onClick={() => void logOut()}><LogOut className="mr-2 size-4" />{t('header.signOut')}</DropdownMenuItem>
            </DropdownMenuContent>
          </DropdownMenu> : <Link to="/auth" className="morpher-icon-button" aria-label={t('header.signIn')}><User aria-hidden="true" /></Link>}
          <button type="button" className="morpher-icon-button" onClick={settings} aria-label={t('nav.settings')}><Settings aria-hidden="true" /></button>
        </div>
      </div>
    </header>
    {desktopNavigation && <aside className="morpher-desktop-sidebar" data-expanded={expanded} onKeyDown={event => { if (event.key === 'Escape') setExpanded(false); }}>
      <Link to="/" className="morpher-sidebar-brand" aria-label={t('nav.home')}><BrandLogo alt="" aria-hidden="true" /></Link>
      <nav id="morpher-desktop-navigation" aria-label={t('morpher.navigation')} tabIndex={0} className="morpher-desktop-navigation">
        {expanded ? navigation : <>
          {renderRows(rail)}
          <button type="button" className="morpher-nav-row" title={t('morpher.moreSections')} aria-label={t('morpher.moreSections')} onClick={() => setExpanded(true)}><MoreHorizontal aria-hidden="true" /><span>{t('morpher.moreSections')}</span></button>
        </>}
      </nav>
      {!expanded && <div className="morpher-sidebar-system">
        <button type="button" className="morpher-icon-button" aria-label={t(user ? 'nav.profile' : 'header.signIn')} onClick={() => go(user ? profilePath : '/auth')}><User /></button>
        <button type="button" className="morpher-icon-button" aria-label={t('nav.settings')} onClick={settings}><Settings /></button>
      </div>}
    </aside>}
    <SheetContent id="morpher-navigation-drawer" side="left" className="morpher-navigation z-[90]" overlayClassName="z-[89]" onCloseAutoFocus={event => { if (navigationTrigger.current?.isConnected) { event.preventDefault(); navigationTrigger.current.focus(); } }}>
      <SheetTitle className="sr-only">{t('morpher.navigation')}</SheetTitle>
      <SheetDescription className="sr-only">{t('morpher.navigationDescription')}</SheetDescription>
      <Link to="/" className="morpher-brand" onClick={() => setMenuOpen(false)}><BrandLogo alt="" aria-hidden="true" /><span>Tatakai</span></Link>
      <nav aria-label={t('morpher.navigation')}>{navigation}</nav>
    </SheetContent>
    <nav className="morpher-dock" aria-label={t('morpher.mobileNavigation')}>
      <button type="button" className="morpher-dock-button" aria-current={active('/') || active('/browse') ? 'page' : undefined} onClick={() => go('/')}><Home aria-hidden="true" /><span>{t('nav.home')}</span></button>
      <button type="button" className="morpher-dock-button" onClick={search}><Search aria-hidden="true" /><span>{t('nav.search')}</span></button>
      <button type="button" className="morpher-dock-button" aria-current={active('/watchlist') || active('/favorites') ? 'page' : undefined} onClick={() => go('/watchlist')}><Library aria-hidden="true" /><span>{t('morpher.library')}</span></button>
      <button type="button" className="morpher-dock-button" aria-current={active('/community') ? 'page' : undefined} onClick={() => go('/community')}><MessageCircle aria-hidden="true" /><span>{t('migration.social')}</span></button>
      <button type="button" className="morpher-dock-button" onClick={openNavigation} aria-expanded={menuOpen} aria-controls="morpher-navigation-drawer"><MoreHorizontal aria-hidden="true" /><span>{t('morpher.more')}</span></button>
    </nav>
  </Sheet>;
}
