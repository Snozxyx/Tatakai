import { ArrowLeft, Star } from 'lucide-react';
import { Link } from 'react-router-dom';
import { useTranslation } from 'react-i18next';
import type { PosterItem } from '@/components/anime/discover/types';
import { contentModePath } from '@/lib/adultMode';
import { CinemaPoster } from './CinemaMedia';

export function CinemaReadingCatalogHeading({ kind, heading }: { kind: 'manga' | 'novel'; heading: string }) {
  const { t } = useTranslation();
  return <div className="cinema-browse-heading cinema-reading-catalog-heading">
    <Link className="cinema-circle" to={contentModePath('/' + kind)} aria-label={t('common.back')}><ArrowLeft size={18} /></Link>
    <h1>{heading}</h1>
  </div>;
}

export function CinemaReadingCatalogGrid({ posters, busy }: { posters: PosterItem[]; busy: boolean }) {
  return <div className="cinema-poster-grid" aria-busy={busy}>
    {posters.map((item, index) => <CinemaPoster key={item.key}
      item={{ id: item.key, name: item.title, poster: item.poster, isAdult: item.isAdult }}
      href={contentModePath(item.href)} fallbackPoster={item.fallbackPoster} eager={index < 6}>
      {item.meta && <span>{item.meta}</span>}
      {item.score && <span className="cinema-score"><Star size={11} fill="currentColor" aria-hidden="true" />{item.score}</span>}
    </CinemaPoster>)}
  </div>;
}
