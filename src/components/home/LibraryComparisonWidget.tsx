import { ArrowUpRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import './library-comparison-widget.css';

const widgetArt = '/assets/image/modals/library-comparison-home';

export function LibraryComparisonWidget() {
  const { t } = useTranslation();
  return (
    <section className="library-comparison-widget" aria-labelledby="library-comparison-widget-title">
      <div className="library-comparison-widget-copy">
        <h2 id="library-comparison-widget-title">{t('libraryComparison.title')}</h2>
        <p>{t('libraryComparison.widgetDescription')}</p>
        <Link to="/library/compare">
          {t('libraryComparison.open')} <ArrowUpRight aria-hidden="true" size={17} />
        </Link>
      </div>
      <img
        className="library-comparison-widget-art"
        src={widgetArt + '-320.webp'}
        srcSet={widgetArt + '-320.webp 320w, ' + widgetArt + '-640.webp 640w'}
        sizes="(max-width: 640px) 152px, 310px"
        alt=""
        loading="lazy"
        decoding="async"
        width={320}
        height={533}
        draggable={false}
      />
    </section>
  );
}
