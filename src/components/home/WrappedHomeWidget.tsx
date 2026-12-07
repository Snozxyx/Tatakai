import { ArrowUpRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Link } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import './wrapped-home-widget.css';

export function WrappedHomeWidget() {
  const { user, profile, isLoading } = useAuth();
  if (isLoading || !user || user.is_anonymous) return null;
  return <WrappedHomeWidgetCard name={profile?.display_name || profile?.username} />;
}

/** The home teaser stays light; recap queries and video load on /wrapped. */
export function WrappedHomeWidgetCard({ name }: { name?: string | null }) {
  const { t } = useTranslation();
  return (
    <section className="wrapped-home-widget" aria-labelledby="wrapped-home-title">
      <img data-image-original className="wrapped-home-backdrop" src="/wrapped/hero.webp"
        alt="" loading="lazy" decoding="async" width={1920} height={1080} />
      <div className="wrapped-home-copy">
        <p className="wrapped-home-edition">{t('wrapped.home.edition', { defaultValue: 'Your Tatakai Wrapped · 2026' })}</p>
        <h2 id="wrapped-home-title">{t('wrapped.home.title', { defaultValue: 'Your year.' })}<br />
          <i>{t('wrapped.home.subtitle', { defaultValue: 'Another world.' })}</i></h2>
        <p className="wrapped-home-description">{name
          ? t('wrapped.home.personalDescription', { defaultValue: '{{name}}, revisit the stories that made your year.', name })
          : t('wrapped.home.description', { defaultValue: 'Revisit the stories that made your year.' })}
          <span>{t('wrapped.home.media', { defaultValue: 'Anime, manga, novels—and the people along the way.' })}</span>
        </p>
        <Link className="wrapped-home-open" to="/wrapped">
          {t('wrapped.home.open', { defaultValue: 'Open my Wrapped' })}<ArrowUpRight size={18} aria-hidden="true" />
        </Link>
        <p className="wrapped-home-footnote">{t('wrapped.home.share', { defaultValue: 'Made from your memories. Yours to share.' })}</p>
      </div>
      <div className="wrapped-home-film" aria-hidden="true">
        <span className="wrapped-home-year">20<i>26</i></span>
        <div className="wrapped-home-frame">
          <img data-image-original src="/wrapped/howl.webp" alt="" loading="lazy" decoding="async" width={420} height={260} />
          <span>{t('wrapped.home.artCaption', { defaultValue: 'A year in another world' })}</span>
        </div>
        <span className="wrapped-home-film-credit">TATAKAI ORIGINAL · WRAPPED 2026</span>
      </div>
    </section>
  );
}
