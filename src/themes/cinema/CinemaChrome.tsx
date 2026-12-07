import { useEffect, useState } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { Bookmark, ChevronDown, Clock, Grid2X2, House, Search, UserRound } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { BrandLogo } from '@/components/branding/BrandLogo';
import { HeaderSocialActions } from '@/components/layout/HeaderSocialActions';
import { sidebarIcon } from '@/components/layout/sidebarIcons';
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu';
import { useSettingsModal } from '@/contexts/SettingsModalContext';
import { useAuth } from '@/contexts/AuthContext';
import { useIsNativeApp, useIsDesktopApp } from '@/hooks/ui/useIsNativeApp';
import { contentModePath, getAdultMode } from '@/lib/adultMode';
import { useAdultModeExit } from '@/components/content/adultModeExit';
import { openGlobalSearch } from '@/lib/globalSearchEvents';
import { sidebarItemLabel, sidebarOverflowItems, sidebarRailItems, useSidebarPreferences } from '@/lib/sidebarCustomization';
import { openSidebarLink } from '@/lib/sidebarLinks';

export function CinemaChrome() {
  const { t } = useTranslation();
  const location = useLocation();
  const navigate = useNavigate();
  const native = useIsNativeApp();
  const desktop = useIsDesktopApp();
  const { user, profile, isAdmin, isModerator, isBanned, signOut } = useAuth();
  const { openSettings } = useSettingsModal();
  const leaveAdultMode = useAdultModeExit();
  const adult = getAdultMode() === 'adult';
  const { preferences } = useSidebarPreferences();
  const [scrolled, setScrolled] = useState(false);
  const home = contentModePath(native ? '/' : '/browse');
  const currentPath = contentModePath(location.pathname, 'sfw');
  const onHome = location.pathname === home || (native && location.pathname === '/browse');
  const onManga = /^\/manga(?:\/|$)/.test(currentPath);
  const onNovels = /^\/novel(?:\/|$)/.test(currentPath);
  const latest = home + '#latest-episodes';
  const genre = contentModePath(onManga ? '/manga/discover' : onNovels ? '/novel/discover' : '/genre');
  const hero = onHome || /^\/(?:anime\/[^/]+|manga(?:\/(?!discover$|genre$)[^/]+)?|novel(?:\/(?!discover$|genre$)[^/]+)?)$/.test(currentPath);
  const nav = [
    { label: t('cinema.home'), path: home, icon: House, active: onHome && !location.hash },
    { label: t('morpher.browse'), path: genre, icon: Grid2X2, active: /^\/(?:(?:manga|novel)\/)?(?:genre|discover)(?:\/|$)/.test(currentPath) },
    { label: t('cinema.latest', 'Latest'), path: latest, icon: Clock, active: onHome && location.hash === '#latest-episodes' },
    { label: t('morpher.library'), path: '/watchlist', icon: Bookmark, active: location.pathname === '/watchlist' },
  ];
  const links = [...sidebarRailItems(preferences, desktop), ...sidebarOverflowItems(preferences, desktop)]
    .filter(item => !['/', '/browse', '/anime', '/manga', '/novel', '/genre', '/watchlist'].includes(item.path));

  useEffect(() => {
    const update = () => setScrolled(window.scrollY > 12);
    update();
    window.addEventListener('scroll', update, { passive: true });
    return () => window.removeEventListener('scroll', update);
  }, [location.pathname]);

  const renderLink = (item: typeof nav[number], mobile = false) =>
    <Link key={item.path} to={item.path} aria-current={item.active ? 'page' : undefined}>
      {mobile && <item.icon aria-hidden="true" />}<span>{item.label}</span>
    </Link>;
  const profileUrl = profile?.username ? `/@${profile.username}` : '/profile';

  return <>
    <header className="cinema-header" data-hero={hero} data-scrolled={scrolled} data-adult={adult || undefined}>
      <div className="cinema-header-inner cinema-width">
        <Link className="cinema-brand" to={home}><BrandLogo alt="" /><span>Tatakai</span></Link>
        <nav className="cinema-desktop-nav" aria-label={t('morpher.mobileNavigation')}>
          {nav.slice(0, 3).map(item => renderLink(item))}
          <Link to={contentModePath('/manga')} aria-current={onManga ? 'page' : undefined}>{t('nav.manga', 'Manga')}</Link>
          <Link to={contentModePath('/novel')} aria-current={onNovels ? 'page' : undefined}>{t('nav.novels')}</Link>
          {renderLink(nav[3])}
        </nav>
        <button id="cinema-search-trigger" type="button" className="cinema-header-search" onClick={openGlobalSearch} aria-label={t('header.searchAria')}>
          <Search aria-hidden="true" /><span>{t('nav.search')}</span><kbd>Ctrl K</kbd>
        </button>
        {adult && <button className="cinema-exit-adult" type="button" onClick={() => leaveAdultMode()} aria-label={t('morpher.exitAdult')}>{t('cinema.turnOffShort')}</button>}
        {user && !isBanned && <div className="cinema-social"><HeaderSocialActions /></div>}
        <DropdownMenu>
          <DropdownMenuTrigger className="cinema-more" aria-label={t('morpher.more')}><span>{t('morpher.more')}</span><ChevronDown aria-hidden="true" size={15} /></DropdownMenuTrigger>
          <DropdownMenuContent className="max-h-[70dvh] min-w-48 overflow-y-auto" align="end">
            <DropdownMenuItem onSelect={() => openSettings('appearance')}>{t('app.appearance_41def7a0')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => openSettings()}>{t('nav.settings')}</DropdownMenuItem>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => navigate(contentModePath('/manga'))}>{t('nav.manga', 'Manga')}</DropdownMenuItem>
            <DropdownMenuItem onSelect={() => navigate(contentModePath('/novel'))}>{t('nav.novels')}</DropdownMenuItem>
            {links.map(item => {
              const Icon = sidebarIcon(item.id);
              return <DropdownMenuItem key={item.id} onSelect={() => openSidebarLink(item, path => navigate(contentModePath(path)))}>
                <Icon aria-hidden="true" size={16} />{sidebarItemLabel(item, t)}
              </DropdownMenuItem>;
            })}
            {(isAdmin || isModerator) && <DropdownMenuItem onSelect={() => navigate('/admin')}>{t('header.adminPanel')}</DropdownMenuItem>}
            {user && <DropdownMenuItem onSelect={() => { void signOut().then(() => navigate('/auth')); }}>{t('header.signOut', 'Sign out')}</DropdownMenuItem>}
          </DropdownMenuContent>
        </DropdownMenu>
        <Link className="cinema-primary cinema-account" to={user ? profileUrl : '/auth'} aria-label={t(user ? 'nav.profile' : 'header.signIn')}>
          <UserRound aria-hidden="true" size={17} /><span>{t(user ? 'nav.profile' : 'header.signIn')}</span>
        </Link>
      </div>
    </header>
    <nav className="cinema-dock" aria-label={t('morpher.mobileNavigation')}>
      {nav.slice(0, 3).map(item => renderLink(item, true))}
      <button type="button" onClick={openGlobalSearch}><Search aria-hidden="true" /><span>{t('nav.search')}</span></button>
      {renderLink(nav[3], true)}
    </nav>
  </>;
}
