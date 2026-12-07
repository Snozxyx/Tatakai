import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { BookOpen, ChevronLeft, ChevronRight, Pause, Play } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { WatchlistButton } from '@/components/anime/WatchlistButton';
import { SpotlightPart, SpotlightPresentation, useSpotlightPresentation } from '@/components/customization/SpotlightPresentation';
import { useMotionPreference } from '@/hooks/ui/useMotionPreference';
import { useVisibleAutoplay } from '@/hooks/ui/useVisibleAutoplay';
import { contentModePath } from '@/lib/adultMode';
import type { SpotlightAnime } from '@/types/anime';
import { cinemaAnimePath } from './animePath';
import { CinemaImage, CinemaTitle } from './CinemaMedia';

export function CinemaSpotlight({ items, kind = 'anime' }: {
  items: Array<SpotlightAnime & { href?: string }>;
  kind?: 'anime' | 'manga' | 'novel';
}) {
  const { t } = useTranslation();
  const reducedMotion = useMotionPreference();
  const { ref, visible } = useVisibleAutoplay();
  const presentation = useSpotlightPresentation();
  const [index, setIndex] = useState(0);
  const [paused, setPaused] = useState(false);
  const [focused, setFocused] = useState(false);
  const count = Math.min(items.length, 5);
  const step = (delta: number) => setIndex(value => (value + delta + count) % count);
  const item = items[index % count];
  useEffect(() => {
    if (count < 2 || paused || focused || !visible || reducedMotion) return;
    const timer = window.setInterval(() => setIndex(value => (value + 1) % count), 6500);
    return () => window.clearInterval(timer);
  }, [count, focused, paused, reducedMotion, visible]);
  if (!item) return null;

  const anime = kind === 'anime';
  const titlePath = item.href || (anime ? cinemaAnimePath(item) : contentModePath('/' + kind + '/' + encodeURIComponent(item.id)));
  const ActionIcon = anime ? Play : BookOpen;
  return <SpotlightPresentation>
    <section ref={ref} className="cinema-spotlight" aria-label={t(anime ? 'cinema.featured' : kind === 'manga' ? 'cinema.featuredManga' : 'cinema.featuredNovels')}
      onFocus={() => setFocused(true)}
      onBlur={event => { if (!event.currentTarget.contains(event.relatedTarget)) setFocused(false); }}>
      <CinemaImage src={item.banner} fallback={item.poster} className="cinema-backdrop" eager />
      <div className="cinema-backdrop-shade" data-spotlight-shade />
      <div className="cinema-spotlight-inner cinema-width">
        <div className="cinema-spotlight-copy" data-spotlight-copy>
          <SpotlightPart part="title"><div data-spotlight-title><CinemaTitle title={item.name} logo={item.titleLogo || item.logo} /></div></SpotlightPart>
          {presentation?.showMetadata !== false && <SpotlightPart part="details"><div className="cinema-pills" data-spotlight-metadata>
            {item.otherInfo.map((value, position) => <span key={position}>{value}</span>)}
          </div></SpotlightPart>}
          {item.description && presentation?.showDescription !== false && <SpotlightPart part="description"><p className="cinema-synopsis" data-spotlight-description>{item.description.replace(/<[^>]*>/g, '')}</p></SpotlightPart>}
          <SpotlightPart part="actions"><div className="cinema-actions" data-spotlight-actions>
            <Link className="cinema-primary" to={titlePath}><ActionIcon size={19} aria-hidden="true" />{t(anime ? 'app.watch_now_fe70cb6e' : 'cinema.viewTitle')}</Link>
            {anime ? <WatchlistButton animeId={item.id} animeName={item.name} animePoster={item.poster} variant="icon" /> :
              <Link className="cinema-tool" to={contentModePath('/' + kind + '/discover')}>{t('morpher.browse')}</Link>}
          </div></SpotlightPart>
        </div>
        {count > 1 && <div className="cinema-carousel-controls">
          {!reducedMotion && <button type="button" className="cinema-circle" aria-pressed={paused} aria-label={t(paused ? 'migration.resumeRotation' : 'migration.pauseRotation')} onClick={() => setPaused(value => !value)}>
            {paused ? <Play size={18} /> : <Pause size={18} />}
          </button>}
          <button type="button" className="cinema-circle" onClick={() => step(-1)} aria-label={t('common.previous')}><ChevronLeft /></button>
          <button type="button" className="cinema-circle" onClick={() => step(1)} aria-label={t('common.next')}><ChevronRight /></button>
        </div>}
      </div>
    </section>
  </SpotlightPresentation>;
}
