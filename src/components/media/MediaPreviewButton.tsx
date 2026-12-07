import { Maximize2 } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { useAppThemePresentation } from '@/hooks/ui/useAppThemePresentation';
import { useLightbox } from './ImageLightbox';

/** A separate cover action preserves detail-card navigation and reader actions. */
export function MediaPreviewButton({ url, alt }: { url?: string | null; alt?: string }) {
  const { t } = useTranslation();
  const { open } = useLightbox();
  const morpher = useAppThemePresentation() === 'morpher';
  if (!morpher || !url) return null;
  return <button type="button" className="absolute bottom-3 right-3 z-10 grid size-11 place-items-center rounded-lg border border-white/20 bg-black/60 text-white hover:bg-black/80 focus-visible:outline focus-visible:outline-2 focus-visible:outline-primary"
    aria-label={t('morpher.viewImage')} onClick={event => { event.stopPropagation(); open([{ url, alt }], 0, { trigger: event.currentTarget, source: event.currentTarget.parentElement?.querySelector('img') }); }}><Maximize2 className="size-5" aria-hidden="true" /></button>;
}
