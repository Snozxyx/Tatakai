import { useState, type ReactNode } from 'react';
import { ArrowLeft, Star } from 'lucide-react';
import { Link, useLocation } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import { contentModePath } from '@/lib/adultMode';
import { CinemaImage, CinemaTitle } from './CinemaMedia';

export function CinemaReadingHero({ kind, title, poster, fallbackPoster, banner, description, rating, facts, genres, header, actions, tools }: {
  kind: 'manga' | 'novel';
  title: string;
  poster?: string;
  fallbackPoster?: string;
  banner?: string | null;
  description?: string | null;
  rating?: string | null;
  facts: Array<string | undefined | null | false>;
  genres?: string[];
  header?: ReactNode;
  actions: ReactNode;
  tools?: ReactNode;
}) {
  const { t } = useTranslation();
  const [expanded, setExpanded] = useState(false);
  const { pathname } = useLocation();
  const synopsis = description?.replace(/<[^>]*>/g, '').trim();
  const home = contentModePath('/' + kind);
  const back = pathname.startsWith('/x/') ? pathname.split('/').slice(0, 4).join('/') : home;

  return <div className="cinema-reading-hero">
    <div className="cinema-detail-backdrop" aria-hidden="true">
      <CinemaImage src={banner} fallback={poster || fallbackPoster} className="cinema-backdrop" eager />
      <div className="cinema-backdrop-shade" />
    </div>
    <div className="cinema-width">
      {header}
      <Link className="cinema-circle cinema-detail-back" to={back} aria-label={t('common.back')}><ArrowLeft aria-hidden="true" size={19} /></Link>
      <div className="cinema-reading-hero-grid">
        <CinemaImage src={poster} fallback={fallbackPoster} alt={title} className="cinema-detail-poster" eager />
        <div className="cinema-reading-copy">
          <CinemaTitle title={title} />
          <div className="cinema-pills">
            {rating && <span className="cinema-score"><Star size={13} fill="currentColor" aria-hidden="true" />{rating}</span>}
            {facts.filter(Boolean).map((value, index) => <span key={index}>{value}</span>)}
            {genres?.slice(0, 4).map(genre => <Link key={genre} to={contentModePath('/' + kind + '/genre/' + encodeURIComponent(genre.toLowerCase().replace(/\s+/g, '-')))}>{genre}</Link>)}
          </div>
          {synopsis && <div className="cinema-reading-description">
            <p className="cinema-synopsis" data-expanded={expanded}>{synopsis}</p>
            {synopsis.length > 160 && <button className="cinema-expand" type="button" aria-expanded={expanded} onClick={() => setExpanded(value => !value)}>
              {t(expanded ? 'cinema.less' : 'morpher.more')}
            </button>}
          </div>}
          {actions}
          {tools && <div className="cinema-reading-tools">{tools}</div>}
        </div>
      </div>
    </div>
  </div>;
}
