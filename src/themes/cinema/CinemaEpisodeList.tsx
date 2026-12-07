import { useEffect, useId, useState } from 'react';
import { ArrowDownUp, ChevronLeft, ChevronRight, LayoutGrid, List, Play, Search } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { CinemaImage } from './CinemaMedia';
import { CinemaLoading } from './CinemaLoading';

export interface CinemaEpisode {
  id: string;
  number?: number;
  title?: string;
  image?: string;
  overview?: string;
  airDate?: string;
  runtime?: number;
  unaired?: boolean;
  filler?: boolean;
}

const PAGE_SIZE = 24;

export function CinemaEpisodeList({ episodes, onSelect, selectedId, poster, loading = false, rail = false }: {
  episodes: CinemaEpisode[];
  onSelect(id: string): void;
  selectedId?: string;
  poster?: string;
  loading?: boolean;
  rail?: boolean;
}) {
  const { t } = useTranslation();
  const headingId = useId();
  const [query, setQuery] = useState('');
  const [descending, setDescending] = useState(false);
  const [numbersOnly, setNumbersOnly] = useState(false);
  const [page, setPage] = useState(0);
  const normalized = query.toLocaleLowerCase().trim();
  const rows = episodes.filter(episode => !normalized
    || String(episode.number ?? '').includes(normalized)
    || episode.title?.toLocaleLowerCase().includes(normalized));
  if (descending) rows.reverse();
  const selectedIndex = rows.findIndex(episode => episode.id === selectedId);
  const pageCount = Math.ceil(rows.length / PAGE_SIZE);
  const currentPage = Math.min(page, Math.max(0, pageCount - 1));

  useEffect(() => {
    if (selectedIndex >= 0) setPage(Math.floor(selectedIndex / PAGE_SIZE));
  }, [selectedIndex]);

  return <section className="cinema-episode-list" data-rail={rail || undefined} aria-labelledby={headingId}>
    <h2 id={headingId}>{t('app.episodes_49d641ba')} <small>{episodes.length || ''}</small></h2>
    <label className="cinema-search-field">
      <Search size={16} aria-hidden="true" />
      <input type="search" aria-label={t('cinema.searchEpisodes', 'Search episodes')} placeholder={t('cinema.searchEpisodes', 'Search episodes')}
        value={query} onChange={event => { setQuery(event.target.value); setPage(0); }} />
    </label>
    <div className="cinema-episode-tools">
      <button type="button" className="cinema-tool" onClick={() => { setDescending(value => !value); setPage(0); }}>
        <ArrowDownUp size={15} aria-hidden="true" />{descending ? t('cinema.newestFirst', 'Newest first') : t('cinema.oldestFirst', 'Oldest first')}
      </button>
      <button type="button" className="cinema-tool" aria-label={t('cinema.numberGrid', 'Episode number grid')} aria-pressed={numbersOnly}
        onClick={() => setNumbersOnly(value => !value)}>{numbersOnly ? <List size={16} /> : <LayoutGrid size={16} />}</button>
    </div>
    {loading ? <CinemaLoading />
      : !rows.length ? <p className="cinema-empty">{t('cinema.noEpisodes', 'No episodes found.')}</p>
      : <ul className="cinema-episode-list-items" data-numbers={numbersOnly || undefined}>
        {rows.slice(currentPage * PAGE_SIZE, (currentPage + 1) * PAGE_SIZE).map(episode => {
          const label = episode.number == null ? episode.title || t('migration.episodeShort') : `${t('migration.episodeShort')} ${episode.number}`;
          return <li key={episode.id}>
            <button type="button" className="cinema-episode-row" aria-current={selectedId === episode.id ? 'true' : undefined}
              aria-label={episode.title && label !== episode.title ? `${label}: ${episode.title}` : label}
              disabled={episode.unaired} onClick={() => onSelect(episode.id)}>
              {numbersOnly ? <span>{episode.number ?? episode.title}</span> : <>
                <span className="cinema-episode-thumbnail">
                  <CinemaImage src={episode.image} fallback={poster} className="cinema-episode-image" />
                  <span>{label}</span>
                  {episode.runtime != null && <small>{episode.runtime}m</small>}
                </span>
                <span className="cinema-episode-copy">
                  <strong>{episode.title || label}</strong>
                  {episode.overview && <span className="cinema-episode-overview">{episode.overview}</span>}
                  <small>{episode.unaired ? t('app.upcoming_523baab9') : episode.filler ? t('cinema.filler') : ''}{episode.airDate && `${episode.unaired || episode.filler ? ' · ' : ''}${episode.airDate}`}</small>
                </span>
                {selectedId === episode.id && <Play size={14} fill="currentColor" aria-hidden="true" />}
              </>}
            </button>
          </li>;
        })}
      </ul>}
    {pageCount > 1 && <div className="cinema-pager">
      <button type="button" className="cinema-circle" aria-label={t('common.previous')} onClick={() => setPage(currentPage - 1)} disabled={currentPage === 0}><ChevronLeft size={19} /></button>
      <span>{currentPage + 1} / {pageCount}</span>
      <button type="button" className="cinema-circle" aria-label={t('common.next')} onClick={() => setPage(currentPage + 1)} disabled={currentPage >= pageCount - 1}><ChevronRight size={19} /></button>
    </div>}
  </section>;
}
