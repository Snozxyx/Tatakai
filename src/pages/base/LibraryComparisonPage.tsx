import { useEffect, useRef, useState } from 'react';
import { ArrowLeft, ArrowUpRight, Bookmark, BookOpen, Clapperboard, LibraryBig } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link, useLocation, useNavigate, useSearchParams } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { CachedProfileImage } from '@/components/ui/cached-profile-image';
import { SlidingTabList } from '@/components/ui/sliding-tab-list';
import { LibrarySwipeDeck } from '@/components/library/LibrarySwipeDeck';
import {
  type ComparisonFilter, type ComparisonPerson, type ComparisonPool, type ComparisonTitle,
  useComparisonPeople, useComparisonPreview, useComparisonTitles, useSaveComparisonTitle,
} from '@/hooks/community/useLibraryComparison';
import type { LibraryKind } from '@/lib/favoritesLibrary';
import { disableAdultMode, getAdultMode } from '@/lib/adultMode';
import { isProfileThemeAssetPath } from '@/lib/profileThemeAssets';
import './library-comparison.css';

const kinds = ['anime', 'manga', 'novel'] as const;
const filters = ['all', 'shared', 'new'] as const;
const pools = ['friends', 'discover'] as const;
const kindIcon = { anime: Clapperboard, manga: BookOpen, novel: LibraryBig };
const personIdPattern = /^[a-f\d]{8}(?:-[a-f\d]{4}){3}-[a-f\d]{12}$/i;
const signInArt = '/assets/image/modals/library-comparison-sign-in';

function publicProfilePath(username?: string | null) {
  const handle = username?.trim();
  return handle && handle !== '.' && handle !== '..' ? `/user/${encodeURIComponent(handle)}` : undefined;
}

function profileImageSource(value?: string | null) {
  const source = value?.trim();
  return source && (/^(?:https?:\/\/|\/(?!\/))/i.test(source) || isProfileThemeAssetPath(source)) ? source : undefined;
}

function PersonCard({ person, name }: { person: ComparisonPerson; name: string }) {
  const { t } = useTranslation();
  const [failedImages, setFailedImages] = useState<string[]>([]);
  const banner = profileImageSource(person.banner_url);
  const avatar = profileImageSource(person.avatar_url);
  const bannerVisible = Boolean(banner && !failedImages.includes(banner));
  const backdrop = bannerVisible ? banner : avatar && !failedImages.includes(avatar) ? avatar : undefined;
  const profilePath = publicProfilePath(person.username);
  const identity = (
    <>
      <Avatar className="library-person-avatar" aria-hidden="true">
        <AvatarImage alt="" src={avatar} referrerPolicy="no-referrer" draggable={false} />
        <AvatarFallback>{Array.from(name)[0]?.toLocaleUpperCase()}</AvatarFallback>
      </Avatar>
      <div className="library-person-name">
        <h2>{name}</h2>
        {person.username && person.username !== name && <p>@{person.username}</p>}
      </div>
    </>
  );

  return (
    <div className="library-person-card" data-backdrop={backdrop ? (bannerVisible ? 'banner' : 'avatar') : undefined}>
      {backdrop && (
        <CachedProfileImage
          key={backdrop}
          className="library-person-banner"
          src={backdrop} alt="" decoding="async" referrerPolicy="no-referrer" draggable={false}
          onError={() => setFailedImages(previous => [...previous, backdrop])}
        />
      )}
      {profilePath ? (
        <Link className="library-person-identity" to={profilePath} aria-label={t('libraryComparison.viewProfile', { name })} draggable={false}>
          {identity}
          <ArrowUpRight className="library-person-profile-arrow" size={20} aria-hidden="true" />
        </Link>
      ) : <div className="library-person-identity">{identity}</div>}
    </div>
  );
}

function PreviewCover({ kind, media_id, title, poster }: {
  kind: LibraryKind; media_id: string; title: string; poster: string | null;
}) {
  const [failed, setFailed] = useState(false);
  const Icon = kindIcon[kind];
  const image = profileImageSource(poster);
  return (
    <Link className="library-preview-title" to={`/${kind}/${encodeURIComponent(media_id)}`} onClick={event => {
      if (!event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey && getAdultMode() === 'adult') disableAdultMode();
    }}>
      <span className="library-preview-cover" aria-hidden="true">
        {image && !failed
          ? <CachedProfileImage src={image} alt="" loading="lazy" referrerPolicy="no-referrer" onError={() => setFailed(true)} />
          : <Icon size={24} strokeWidth={1.5} />}
      </span>
      <span>{title}</span>
    </Link>
  );
}

function LibraryPreview({ viewer, person, onCompare }: {
  viewer: string; person: string; onCompare: (kind: LibraryKind, filter: ComparisonFilter) => void;
}) {
  const { t, i18n } = useTranslation();
  const query = useComparisonPreview(viewer, person);
  const data = query.isError ? undefined : query.data;
  const shared = data?.counts.some(row => row.shared_count > 0);
  const unavailable = query.error !== null && 'code' in query.error && query.error.code === '42501';
  const number = new Intl.NumberFormat(i18n.language);
  return (
    <aside className="library-comparison-preview" aria-label={t('libraryComparison.preview')}>
      <h2>{t('libraryComparison.preview')}</h2>
      {data ? <>
        <table className="library-preview-counts">
          <thead><tr><th scope="col"><span className="sr-only">{t('libraryComparison.mediaType')}</span></th>
            <th scope="col">{t('libraryComparison.shared')}</th><th scope="col">{t('libraryComparison.newToYou')}</th></tr></thead>
          <tbody>{data.counts.map(row => {
            const Icon = kindIcon[row.kind];
            return <tr key={row.kind}>
              <th scope="row"><span><Icon size={16} aria-hidden="true" />{t(`libraryComparison.${row.kind}`)}</span></th>
              {(['shared', 'new'] as const).map(filter => {
                const count = filter === 'shared' ? row.shared_count : row.new_count;
                return <td key={filter}>{count > 0 ? (
                  <button type="button" onClick={() => onCompare(row.kind, filter)}
                    aria-label={t('libraryComparison.openPreviewCount', {
                      count, kind: t(`libraryComparison.${row.kind}`),
                      filter: t(filter === 'shared' ? 'libraryComparison.shared' : 'libraryComparison.newToYou'),
                    })}>{number.format(count)}<ArrowUpRight size={13} aria-hidden="true" /></button>
                ) : <span>{number.format(0)}</span>}</td>;
              })}
            </tr>;
          })}</tbody>
        </table>
        {data.titles.length > 0 && <div className="library-preview-samples">
          <h3>{t(shared ? 'libraryComparison.sharedTitles' : 'libraryComparison.newToYou')}</h3>
          <div>{data.titles.map(title => <PreviewCover key={title.kind + ':' + title.media_id} {...title} />)}</div>
        </div>}
      </> : query.isError ? (
        <div className="library-preview-notice">
          <p role="alert">{t(unavailable ? 'libraryComparison.libraryUnavailable' : 'libraryComparison.previewError')}</p>
          {!unavailable && <button type="button" onClick={() => void query.refetch()}>{t('libraryComparison.retry')}</button>}
        </div>
      ) : <p className="library-preview-notice" role="status">{t('libraryComparison.loadingPreview')}</p>}
    </aside>
  );
}

function useLoadNextCard(shouldLoad: boolean, fetchNextPage: () => Promise<unknown>) {
  useEffect(() => {
    if (shouldLoad) void fetchNextPage();
  }, [shouldLoad, fetchNextPage]);
}

function DeckNotice({ message, action, onAction, error = false }: {
  message: string; action?: string; onAction?: () => void; error?: boolean;
}) {
  return (
    <div className="library-deck-notice">
      <p role={error ? 'alert' : 'status'}>{message}</p>
      {action && onAction && <button type="button" onClick={onAction}>{action}</button>}
    </div>
  );
}

function ComparisonSwitcher<Key extends string>({ label, options, selected, onSelect, disabled }: {
  label: string; options: readonly Key[]; selected: Key; onSelect: (value: Key) => void; disabled?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <SlidingTabList className="library-comparison-switcher" role="group" aria-label={label}>
      {options.map(key => (
        <button type="button" aria-pressed={key === selected} key={key} disabled={disabled} onClick={() => onSelect(key)}>
          {t(`libraryComparison.${key}`)}
        </button>
      ))}
    </SlidingTabList>
  );
}

function TitleCard({ title, kind }: { title: ComparisonTitle; kind: LibraryKind }) {
  const { t } = useTranslation();
  const [posterFailed, setPosterFailed] = useState(false);
  const adultMode = getAdultMode() === 'adult';
  const Icon = kindIcon[kind];
  const showPoster = !posterFailed && title.poster && /^https?:\/\//i.test(title.poster);
  const listStatus = (status: string) => t(`feedback.status.${status}`, status);
  return (
    <div className="library-title-card">
      <div className="library-title-poster" aria-hidden="true">
        {showPoster
          ? <img alt="" src={title.poster!} referrerPolicy="no-referrer" draggable={false} onError={() => setPosterFailed(true)} />
          : <Icon size={32} strokeWidth={1.5} />}
      </div>
      <div className="library-title-copy">
        <span className="library-title-bookmark"><Bookmark size={14} aria-hidden="true" />{t(`libraryComparison.${kind}`)}</span>
        <h3>{title.title}</h3>
        <dl>
          <div><dt>{t('libraryComparison.theirList')}</dt><dd>{listStatus(title.status)}</dd></div>
          <div><dt>{t('libraryComparison.yourList')}</dt><dd>{title.viewer_status
            ? listStatus(title.viewer_status) : t('libraryComparison.new')}</dd></div>
        </dl>
        <Link to={`/${kind}/${encodeURIComponent(title.media_id)}`} onClick={event => {
          if (adultMode && !event.metaKey && !event.ctrlKey && !event.altKey && !event.shiftKey) disableAdultMode();
        }}>
          {t(adultMode ? 'libraryComparison.viewTitleRegular' : 'libraryComparison.viewTitle')} <ArrowUpRight size={15} aria-hidden="true" />
        </Link>
      </div>
    </div>
  );
}

function TitleDeck({ viewer, person, personName, profilePath, onBack }: {
  viewer: string; person: string; personName?: string; profilePath?: string; onBack: () => void;
}) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const requestedKind = params.get('kind');
  const requestedFilter = params.get('filter');
  const kind: LibraryKind = kinds.includes(requestedKind as LibraryKind) ? requestedKind as LibraryKind : 'anime';
  const filter: ComparisonFilter = filters.includes(requestedFilter as ComparisonFilter) ? requestedFilter as ComparisonFilter : 'all';
  function changeFilter(key: 'kind' | 'filter', value: string) {
    setParams(previous => { const next = new URLSearchParams(previous); next.set(key, value); return next; },
      { replace: true, preventScrollReset: true, state: location.state });
    setFeedback(null);
  }
  const [seen, setSeen] = useState<Record<string, Set<string>>>({});
  const [feedback, setFeedback] = useState<{ text: string; error?: boolean } | null>(null);
  const query = useComparisonTitles(viewer, person, kind, filter);
  const { save, refreshTitles, saving } = useSaveComparisonTitle(viewer);
  const stateKey = kind + ':' + filter;
  const rows = query.data?.pages.flat() ?? [];
  const unavailable = query.error !== null && 'code' in query.error && query.error.code === '42501';
  const current = (query.isError && !query.isFetchNextPageError) || unavailable
    ? undefined : rows.find(row => !seen[stateKey]?.has(row.row_id));
  const libraryName = personName && !unavailable
    ? t('libraryComparison.personLibrary', { name: personName })
    : t('libraryComparison.compareLibrary');
  const needsPage = !current && query.hasNextPage && !query.isError;
  useLoadNextCard(needsPage && !query.isFetching, query.fetchNextPage);
  const heading = useRef<HTMLHeadingElement>(null);
  useEffect(() => { heading.current?.focus({ preventScroll: true }); }, []);

  async function saveCurrent() {
    if (!current) return false;
    setFeedback(null);
    try {
      const inserted = await save(kind, current);
      setFeedback({ text: t(inserted ? 'libraryComparison.saved' : 'libraryComparison.alreadySaved', { title: current.title }) });
      return true;
    } catch {
      setFeedback({ text: t('libraryComparison.saveError'), error: true });
      return false;
    }
  }

  function advance(direction: 'left' | 'right') {
    if (!current) return;
    setSeen(previous => ({ ...previous, [stateKey]: new Set([...(previous[stateKey] ?? []), current.row_id]) }));
    if (direction === 'right' && !current.viewer_status) refreshTitles();
    else setFeedback(null);
  }

  return (
    <div className="library-comparison-workspace">
      <button className="library-comparison-back" type="button" onClick={onBack}>
        <ArrowLeft size={16} aria-hidden="true" />{t('libraryComparison.backToPeople')}
      </button>
      <h2 ref={heading} tabIndex={-1} className="library-comparison-context" aria-label={libraryName}>
        {profilePath && personName && !unavailable ? (
          <Link to={profilePath} aria-label={t('libraryComparison.viewProfile', { name: personName })}>
            {libraryName}<ArrowUpRight size={18} aria-hidden="true" />
          </Link>
        ) : libraryName}
      </h2>
      <div className="library-comparison-controls">
        <ComparisonSwitcher label={t('libraryComparison.mediaType')} options={kinds} selected={kind} disabled={saving} onSelect={next => changeFilter('kind', next)} />
        <ComparisonSwitcher label={t('libraryComparison.filter')} options={filters} selected={filter} disabled={saving} onSelect={next => changeFilter('filter', next)} />
      </div>
      <p className="sr-only" aria-live="polite">{current?.title}</p>
      {current ? (
        <LibrarySwipeDeck
          cardKey={stateKey + ':' + current.row_id}
          label={current.title}
          acceptLabel={t(current.viewer_status ? 'libraryComparison.next' : 'libraryComparison.save')}
          onAccept={current.viewer_status ? undefined : saveCurrent}
          onAdvance={advance}
        >
          <TitleCard key={current.row_id} title={current} kind={kind} />
        </LibrarySwipeDeck>
      ) : unavailable ? (
        <DeckNotice message={t('libraryComparison.libraryUnavailable')} error />
      ) : query.isError ? (
        <DeckNotice message={t('libraryComparison.titlesError')} action={t('libraryComparison.retry')} error
          onAction={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())} />
      ) : query.isPending || needsPage ? (
        <DeckNotice message={t('libraryComparison.loadingTitles')} />
      ) : rows.length || seen[stateKey]?.size ? (
        <DeckNotice message={t('libraryComparison.titlesFinished')} action={rows.length ? t('libraryComparison.restart') : undefined}
          onAction={() => { setSeen(previous => ({ ...previous, [stateKey]: new Set() })); setFeedback(null); }} />
      ) : (
        <DeckNotice message={t(`libraryComparison.empty_${filter}`)} />
      )}
      <p className="library-comparison-feedback" role={feedback?.error ? 'alert' : 'status'}>{feedback?.text}</p>
    </div>
  );
}

function ComparisonWorkspace({ viewer }: { viewer: string }) {
  const { t } = useTranslation();
  const [params, setParams] = useSearchParams();
  const location = useLocation();
  const navigate = useNavigate();
  const pool: ComparisonPool = params.get('mode') === 'discover' ? 'discover' : 'friends';
  const target = params.get('person');
  const selected = target && personIdPattern.test(target) ? target : null;
  const [seen, setSeen] = useState<Record<ComparisonPool, Set<string>>>({ friends: new Set(), discover: new Set() });
  const query = useComparisonPeople(viewer, pool);
  const rows = query.data?.pages.flat() ?? [];
  const current = query.isError && !query.isFetchNextPageError
    ? undefined : rows.find(person => !seen[pool].has(person.user_id));
  const needsPage = !selected && !current && query.hasNextPage && !query.isError;
  useLoadNextCard(needsPage && !query.isFetching, query.fetchNextPage);
  const people = useRef<HTMLDivElement>(null);
  const hadSelection = useRef(false);
  useEffect(() => {
    if (!selected && hadSelection.current) {
      people.current?.querySelector<HTMLButtonElement>('[aria-pressed="true"]')?.focus({ preventScroll: true });
    }
    hadSelection.current = Boolean(selected);
  }, [selected]);

  function choose(nextPool: ComparisonPool, personId?: string, replace = false, kind?: LibraryKind, filter?: ComparisonFilter) {
    const next = new URLSearchParams();
    if (nextPool === 'discover') next.set('mode', nextPool);
    if (personId) next.set('person', personId);
    if (kind) next.set('kind', kind);
    if (filter) next.set('filter', filter);
    setParams(next, { replace, preventScrollReset: true, state: personId ? { fromLibraryPeople: true } : null });
  }

  if (selected) {
    const person = query.isError ? undefined : rows.find(row => row.user_id === selected);
    const personName = person?.display_name || person?.username || undefined;
    return <TitleDeck key={selected} viewer={viewer} person={selected} personName={personName} profilePath={publicProfilePath(person?.username)} onBack={() => {
      if (location.state?.fromLibraryPeople) navigate(-1);
      else choose(pool, undefined, true);
    }} />;
  }

  const name = current?.display_name || current?.username || t('libraryComparison.member');
  return (
    <div ref={people} className="library-comparison-workspace">
      <ComparisonSwitcher label={t('libraryComparison.people')} options={pools} selected={pool} onSelect={next => choose(next, undefined, true)} />
      <p className="sr-only" aria-live="polite">{current ? name : ''}</p>
      {current ? (
        <div className="library-comparison-people-layout">
        <LibrarySwipeDeck
          cardKey={current.user_id}
          label={name}
          acceptLabel={t('libraryComparison.compare')}
          onAdvance={direction => {
            if (direction === 'right') choose(pool, current.user_id);
            else setSeen(previous => ({ ...previous, [pool]: new Set([...previous[pool], current.user_id]) }));
          }}
        >
          <PersonCard person={current} name={name} />
        </LibrarySwipeDeck>
        <LibraryPreview key={current.user_id} viewer={viewer} person={current.user_id}
          onCompare={(kind, filter) => choose(pool, current.user_id, false, kind, filter)} />
        </div>
      ) : query.isError ? (
        <DeckNotice message={t('libraryComparison.peopleError')} action={t('libraryComparison.retry')} error
          onAction={() => void (query.isFetchNextPageError ? query.fetchNextPage() : query.refetch())} />
      ) : query.isPending || needsPage ? (
        <DeckNotice message={t('libraryComparison.loadingPeople')} />
      ) : rows.length ? (
        <DeckNotice message={t('libraryComparison.peopleFinished')} action={t('libraryComparison.restart')}
          onAction={() => setSeen(previous => ({ ...previous, [pool]: new Set() }))} />
      ) : (
        <DeckNotice message={t(pool === 'friends' ? 'libraryComparison.noFriends' : 'libraryComparison.noDiscover')}
          action={pool === 'friends' ? t('libraryComparison.discover') : undefined} onAction={() => choose('discover', undefined, true)} />
      )}
    </div>
  );
}

export default function LibraryComparisonPage() {
  const { t } = useTranslation();
  const { user, isLoading } = useAuth();
  const [params] = useSearchParams();
  const comparingTitles = Boolean(user && personIdPattern.test(params.get('person') ?? ''));
  return (
    <div className="library-comparison-page" data-comparing-titles={comparingTitles || undefined}>
      <header>
        <h1>{t('libraryComparison.title')}</h1>
        {!comparingTitles && <p>{t('libraryComparison.description')}</p>}
      </header>
      {isLoading ? (
        <DeckNotice message={t('libraryComparison.loadingPeople')} />
      ) : user ? (
        <ComparisonWorkspace key={user.id} viewer={user.id} />
      ) : (
        <div className="library-comparison-sign-in">
          <div>
            <p>{t('libraryComparison.signInDescription')}</p>
            <Link to={'/auth?returnTo=' + encodeURIComponent('/library/compare')}>
              {t('libraryComparison.signIn')} <ArrowUpRight size={16} aria-hidden="true" />
            </Link>
          </div>
          <img
            src={signInArt + '-320.webp'} srcSet={signInArt + '-320.webp 320w, ' + signInArt + '-640.webp 640w'}
            sizes="(max-width: 600px) 144px, 240px" width={320} height={533} alt="" decoding="async" draggable={false}
          />
        </div>
      )}
    </div>
  );
}
