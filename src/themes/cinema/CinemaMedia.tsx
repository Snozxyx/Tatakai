import { useState, type ReactNode } from 'react';
import { Link } from 'react-router-dom';
import { Captions, ImageOff, Mic, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { cinemaAnimePath } from './animePath';
import { getProxiedImageUrl } from '@/lib/api';
import { AdultBadge } from '@/components/MediaCardBadges';
import type { MediaCardMetadata } from '@/types/anime';

/** Skip a broken image for this URL without hiding a later image when the item changes. */
export function CinemaImage({ src, fallback, alt = '', className, eager = false }: {
  src?: string | null;
  fallback?: string | null;
  alt?: string;
  className?: string;
  eager?: boolean;
}) {
  const [failed, setFailed] = useState<string[]>([]);
  const url = [src, fallback].find(value => value && !failed.includes(value));
  return url ? <img className={className} src={getProxiedImageUrl(url)} alt={alt} loading={eager ? 'eager' : 'lazy'}
    decoding="async" onError={() => setFailed(previous => [...previous, url])} /> : <span className={className} aria-hidden="true"><ImageOff size={22} /></span>;
}

export function CinemaTitle({ title, logo }: { title: string; logo?: string }) {
  const [failedLogo, setFailedLogo] = useState('');
  return <h1 className="cinema-title">
    {logo && failedLogo !== logo
      ? <img src={getProxiedImageUrl(logo)} alt={title} onError={() => setFailedLogo(logo)} />
      : title}
  </h1>;
}

export function CinemaPoster({ item, href, eager, fallbackPoster, landscape = false, children }: {
  item: MediaCardMetadata & { id: string; name: string; poster: string; malId?: number | null; anilistId?: number | null };
  href?: string;
  eager?: boolean;
  fallbackPoster?: string;
  landscape?: boolean;
  children?: ReactNode;
}) {
  const { t } = useTranslation();
  return <Link to={href || cinemaAnimePath(item)} className="cinema-poster" data-landscape={landscape || undefined}>
    <CinemaImage src={item.poster} fallback={fallbackPoster || '/placeholder.svg'} className="cinema-poster-image" eager={eager} />
    {item.isAdult && <AdultBadge className="absolute left-2 top-2" />}
    <div className="cinema-poster-copy">
      <span className="cinema-poster-name">{item.name}</span>
      <div className="cinema-poster-meta">
        {children ?? <>
          {item.genres?.[0] && <span className="cinema-poster-genre">{item.genres[0]}</span>}
          {Boolean(item.episodes?.sub) && <span title={t('detailUi.subEpisodes')}><Captions size={12} />{item.episodes?.sub}</span>}
          {Boolean(item.episodes?.dub) && <span title={t('detailUi.dubEpisodes')}><Mic size={12} />{item.episodes?.dub}</span>}
          {Boolean(item.rating) && <span className="cinema-score"><Star size={11} fill="currentColor" />{item.rating}</span>}
        </>}
      </div>
    </div>
  </Link>;
}
