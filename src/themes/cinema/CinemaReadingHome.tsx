import { Link } from 'react-router-dom';
import { ArrowRight, BookOpen, Star } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { HomeCustomization, type HomeSectionDescriptor } from '@/components/customization/HomeCustomization';
import type { UnifiedMediaCardProps } from '@/components/UnifiedMediaCard';
import { contentModePath } from '@/lib/adultMode';
import { toMangaSpotlight } from '@/lib/mangaSpotlight';
import { CinemaLoading } from './CinemaLoading';
import { CinemaPoster } from './CinemaMedia';
import { CinemaSpotlight } from './CinemaSpotlight';

type ReadingCard = UnifiedMediaCardProps['item'];

export function CinemaReadingHome({ kind, loading, failed, retry, spotlights, trending, sections }: {
  kind: 'manga' | 'novel';
  loading: boolean;
  failed: boolean;
  retry(): void;
  spotlights: ReadingCard[];
  trending: ReadingCard[];
  sections: HomeSectionDescriptor[];
}) {
  const { t } = useTranslation();
  const title = t(kind === 'manga' ? 'app.manga_87db0f99' : 'nav.novels');
  const browse = contentModePath('/' + kind + '/discover');
  if (loading) return <CinemaLoading page />;
  if (failed) return <div className="cinema-width cinema-empty" role="alert">
    <p>{t('app.failed_to_load_af14db26')}</p>
    <button type="button" className="cinema-primary" onClick={retry}>{t('app.try_again_042c862e')}</button>
  </div>;

  const firstSections = ['spotlight', 'last-read', 'trending'];
  const ordered = [
    ...firstSections.flatMap(id => sections.filter(section => section.id === id)),
    ...sections.filter(section => !firstSections.includes(section.id)),
  ];

  return <div className="cinema-page cinema-home cinema-reading-home">
    {!spotlights.length && <div className="cinema-width cinema-browse-heading"><h1>{title}</h1><Link className="cinema-tool" to={browse}>{t('morpher.browse')}</Link></div>}
    <HomeCustomization pageId={kind + '-home'} sections={ordered.map(section => {
      if (section.id === 'spotlight') return { ...section, available: spotlights.length > 0,
        node: <CinemaSpotlight items={spotlights.map(toMangaSpotlight)} kind={kind} /> };
      if (section.id === 'trending') return { ...section, available: trending.length > 0,
        node: <section className="cinema-width cinema-home-section">
          <div className="cinema-section-heading"><h2>{t('cinema.trending')}</h2>
            <Link to={browse}>{t('cinema.viewAll')} <ArrowRight size={15} /></Link>
          </div>
          <div className="cinema-poster-shelf">
            {trending.map(item => <CinemaPoster key={item.id} item={item}
              href={item.href || contentModePath('/' + kind + '/' + encodeURIComponent(item.id))}>
              <span className="capitalize">{item.type || title}</span>
              {Boolean(item.chapters) && <span><BookOpen size={12} aria-hidden="true" />{item.chapters}</span>}
              {Boolean(item.rating) && <span className="cinema-score"><Star size={11} fill="currentColor" aria-hidden="true" />{item.rating}</span>}
            </CinemaPoster>)}
          </div>
        </section> };
      return { ...section, node: section.node && <div className="cinema-width cinema-home-section">{section.node}</div> };
    })} />
  </div>;
}
