import { useEffect, useState, type FormEvent } from 'react';
import { ChevronLeft, ChevronRight, Search } from 'lucide-react';
import { useNavigate, useParams, useSearchParams } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { useAniListGenres } from '@/hooks/api/useAniListGenres';
import { DISCOVER_SORTS, discoverYears, genreDisplayName, mediaHref, resolveGenreSlug, useDiscoverMedia } from '@/hooks/api/useDiscover';
import { useMotionPreference } from '@/hooks/ui/useMotionPreference';
import { contentModePath } from '@/lib/adultMode';
import { toAnimeSearchCard } from '@/core';
import { CinemaPoster } from './CinemaMedia';
import { CinemaLoading } from './CinemaLoading';

const formats = ['TV', 'TV_SHORT', 'MOVIE', 'SPECIAL', 'OVA', 'ONA', 'MUSIC'] as const;
const seasons = ['WINTER', 'SPRING', 'SUMMER', 'FALL'] as const;
const statuses = ['FINISHED', 'RELEASING', 'NOT_YET_RELEASED', 'CANCELLED', 'HIATUS'] as const;

function options<T extends string>(param: string | null, allowed: readonly T[]) {
  const match = allowed.find(value => value === param);
  return match ? [match] : undefined;
}

export default function CinemaBrowsePage() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const { genre } = useParams<{ genre?: string }>();
  const [params, setParams] = useSearchParams();
  const reducedMotion = useMotionPreference();
  const { genres } = useAniListGenres();
  const chosenGenre = resolveGenreSlug(genre);
  const sort = DISCOVER_SORTS.find(value => value.id === params.get('sort'))?.id || 'for-you';
  const rawYear = Number(params.get('year'));
  const year = discoverYears().includes(rawYear) ? rawYear : null;
  const rawPage = Number(params.get('page'));
  const page = Number.isSafeInteger(rawPage) && rawPage > 0 ? rawPage : 1;
  const query = params.get('q') || '';
  const [draftQuery, setDraftQuery] = useState(query);
  const [studio, setStudio] = useState(params.get('studio') || '');
  const [tag, setTag] = useState(params.get('tag') || '');
  const [minRating, setMinRating] = useState(params.get('rating') || '');
  useEffect(() => setDraftQuery(query), [query]);
  useEffect(() => {
    setStudio(params.get('studio') || '');
    setTag(params.get('tag') || '');
    setMinRating(params.get('rating') || '');
  }, [params]);
  const rating = Number(params.get('rating'));
  const filters: NonNullable<Parameters<typeof useDiscoverMedia>[0]['filters']> = {
    query: query || undefined,
    tags: params.get('tag') ? [params.get('tag')!] : undefined,
    studio: params.get('studio') ? [params.get('studio')!] : undefined,
    format: options(params.get('format'), formats),
    season: options(params.get('season'), seasons),
    status: options(params.get('status'), statuses),
    rating: rating > 0 && rating <= 100 ? { min: rating } : undefined,
  };
  const { data, isLoading, isError, isFetching, refetch } = useDiscoverMedia({ genre, sort, year, page, filters });
  const media = data?.media || [];
  const patch = (updates: Record<string, string>) => {
    const next = new URLSearchParams(params);
    if (!('page' in updates)) next.delete('page');
    for (const [key, value] of Object.entries(updates)) {
      if (value) next.set(key, value);
      else next.delete(key);
    }
    setParams(next);
  };
  const search = (event: FormEvent) => {
    event.preventDefault();
    patch({ q: draftQuery.trim() });
  };
  const changeGenre = (value: string) => {
    const next = new URLSearchParams(params);
    next.delete('page');
    const path = value ? `/genre/${encodeURIComponent(value.toLowerCase().replace(/\s+/g, '-'))}` : '/genre';
    navigate({ pathname: contentModePath(path), search: next.toString() });
  };
  const goToPage = (next: number) => {
    patch({ page: next === 1 ? '' : String(next) });
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'instant' : 'smooth' });
  };
  const display = (value: string) => value.toLowerCase().replace(/_/g, ' ');
  const heading = genre ? t('discover.genreHeading', { genre: genreDisplayName(genre) }) : t('cinema.browseAnime', 'Browse anime');

  return <div className="cinema-page cinema-browse cinema-width">
    <div className="cinema-browse-heading">
      <h1>{heading}</h1>
      {Boolean(data?.pageInfo.total) && <span>{t('cinema.catalogued', { defaultValue: '{{total}} catalogued', total: data?.pageInfo.total.toLocaleString(i18n.language) })}</span>}
    </div>
    <div className="cinema-filters">
      <form className="cinema-search-field" onSubmit={search}>
        <Search size={17} aria-hidden="true" />
        <input type="search" value={draftQuery} placeholder={t('cinema.searchAnime', 'Search anime')} aria-label={t('cinema.searchAnime', 'Search anime')}
          onChange={event => { setDraftQuery(event.target.value); if (!event.target.value && query) patch({ q: '' }); }} />
      </form>
      <select className="cinema-filter" aria-label={t('discover.sort')} value={sort} onChange={event => patch({ sort: event.target.value === 'for-you' ? '' : event.target.value })}>
        {DISCOVER_SORTS.map(value => <option key={value.id} value={value.id}>{value.id === 'for-you' ? t('cinema.trending', 'Trending') : value.label}</option>)}
      </select>
      <select className="cinema-filter" aria-label={t('discover.genre')} value={chosenGenre || ''} onChange={event => changeGenre(event.target.value)}>
        <option value="">{t('discover.allGenres')}</option>
        {chosenGenre && !genres.includes(chosenGenre) && <option value={chosenGenre}>{chosenGenre}</option>}
        {genres.map(value => <option key={value}>{value}</option>)}
      </select>
      <select className="cinema-filter" aria-label={t('discover.anyYear')} value={year || ''} onChange={event => patch({ year: event.target.value })}>
        <option value="">{t('discover.anyYear')}</option>
        {discoverYears().map(value => <option key={value}>{value}</option>)}
      </select>
      {([
        ['season', t('cinema.season', 'Season'), seasons],
        ['format', t('cinema.format', 'Format'), formats],
        ['status', t('cinema.status', 'Status'), statuses],
      ] as const).map(([key, label, values]) => <select key={key} className="cinema-filter capitalize" aria-label={label} value={options<string>(params.get(key), values)?.[0] || ''} onChange={event => patch({ [key]: event.target.value })}>
        <option value="">{label}</option>
        {values.map(value => <option key={value} value={value}>{display(value)}</option>)}
      </select>)}
      <details className="cinema-advanced">
        <summary>{t('cinema.advanced', 'Advanced')}</summary>
        <form onSubmit={event => { event.preventDefault(); patch({ studio: studio.trim(), tag: tag.trim(), rating: minRating }); }}>
          <label>{t('cinema.studio', 'Studio')}<input value={studio} onChange={event => setStudio(event.target.value)} /></label>
          <label>{t('cinema.tag', 'Tag')}<input value={tag} onChange={event => setTag(event.target.value)} /></label>
          <label>{t('cinema.minimumScore', 'Minimum score (0–100)')}<input type="number" min={0} max={100} value={minRating} onChange={event => setMinRating(event.target.value)} /></label>
          <button className="cinema-primary">{t('cinema.apply')}</button>
        </form>
      </details>
    </div>
    {isError ? <div className="cinema-empty" role="alert"><p>{t('app.failed_to_load_af14db26')}</p><button className="cinema-primary" onClick={() => void refetch()}>{t('app.try_again_042c862e')}</button></div>
      : isLoading ? <CinemaLoading />
      : !media.length ? <p className="cinema-empty">{t('discover.nothingMatches')}</p>
      : <div className="cinema-poster-grid" aria-busy={isFetching}>
        {media.map((item, index) => <CinemaPoster key={item.tatakaiId || item.anilistId || item.malId || index} item={toAnimeSearchCard(item, query)} href={contentModePath(mediaHref(item))} eager={index < 6} />)}
      </div>}
    {data && data.pageInfo.lastPage > 1 && <nav className="cinema-pager" aria-label={t('discover.pagination')}>
      <button type="button" className="cinema-circle" disabled={page <= 1} onClick={() => goToPage(page - 1)} aria-label={t('common.previous')}><ChevronLeft /></button>
      <span>{page} / {data.pageInfo.lastPage}</span>
      <button type="button" className="cinema-circle" disabled={!data.pageInfo.hasNextPage} onClick={() => goToPage(page + 1)} aria-label={t('common.next')}><ChevronRight /></button>
    </nav>}
  </div>;
}
