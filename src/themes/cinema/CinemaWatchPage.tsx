import type { ComponentProps, ReactNode } from 'react';
import { ArrowLeft } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { OpenInAppButton } from '@/components/common/OpenInAppButton';
import { watchMainClass } from '@/components/watch/watchLayout';
import { CinemaEpisodeList } from './CinemaEpisodeList';

/** Keep the player in the same DOM slot when switching presentations. */
export function CinemaWatchPage({ active, desktop, title, onBack, children }: {
  active: boolean;
  desktop: boolean;
  title?: string;
  onBack(): void;
  children: ReactNode;
}) {
  const { t } = useTranslation();
  return <main className={active ? 'cinema-page cinema-width cinema-watch' : watchMainClass(desktop)}>
    {active && <div className="cinema-watch-heading" key="cinema-heading">
      <button type="button" className="cinema-circle" aria-label={t('common.back')} onClick={onBack}><ArrowLeft size={20} /></button>
      <span>{title || t('animeDetail.watch')}</span>
      <OpenInAppButton className="ml-auto hidden rounded-full sm:inline-flex" />
    </div>}
    {children}
  </main>;
}

export function CinemaWatchEpisodes(props: Omit<ComponentProps<typeof CinemaEpisodeList>, 'rail'>) {
  return <aside className="cinema-watch-episodes foldable-watch-episodes">
    <CinemaEpisodeList {...props} rail />
  </aside>;
}
