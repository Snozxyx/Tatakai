import { useEffect, useId, useRef, useState } from 'react';
import { useQuery } from '@tanstack/react-query';
import { useTranslation } from 'react-i18next';
import { Camera, Eye, EyeOff } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog';
import { ScrollableRows } from '@/components/ui/ScrollableRows';
import { resolveApiV3Base } from '@/lib/api/backendOrigin';
import { discardStagedAppearanceAsset, stageAppearanceImage } from '@/lib/appearanceAssets';
import { useActiveThemeId, useCustomization } from '@/hooks/ui/useCustomization';
import type { AppearanceAssetRef } from '@/lib/customization';

interface Screenshot { id: string; preview: string }

function screenshotEndpoint(malId: number) {
  return `${resolveApiV3Base()}/discovery/screenshots/${malId}`;
}

async function shikimoriGallery(malId: number, signal: AbortSignal): Promise<Screenshot[]> {
  const response = await fetch(screenshotEndpoint(malId), { signal });
  const result = await response.json();
  if (!response.ok || !Array.isArray(result?.data)) throw new Error('Shikimori screenshots unavailable.');
  return result.data;
}

async function originalScreenshot(malId: number, screenshot: Screenshot, signal: AbortSignal) {
  const response = await fetch(`${screenshotEndpoint(malId)}/${screenshot.id}`, { signal });
  if (!response.ok) throw new Error('The full-size screenshot is unavailable.');
  const image = await response.blob();
  const suffix = image.type === 'image/jpeg' ? 'jpg' : image.type.split('/')[1];
  return new File([image], `shikimori-${malId}-${screenshot.id.slice(0, 8)}.${suffix}`, { type: image.type });
}

async function desktopPng(file: File) {
  const image = await createImageBitmap(file);
  try {
    const scale = Math.min(1, 3840 / Math.max(image.width, image.height));
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(image.width * scale));
    canvas.height = Math.max(1, Math.round(image.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Could not prepare the image.');
    context.drawImage(image, 0, 0, canvas.width, canvas.height);
    const png = await new Promise<Blob>((resolve, reject) => canvas.toBlob(value => {
      if (value) resolve(value);
      else reject(new Error('Could not prepare the image.'));
    }, 'image/png'));
    return new Uint8Array(await png.arrayBuffer());
  } finally {
    image.close();
  }
}

export function AnimeStills({ malId, title }: { malId?: number | null; title: string }) {
  const { t } = useTranslation();
  const { savePatch, userId } = useCustomization();
  const themeId = useActiveThemeId();
  const section = useRef<HTMLElement>(null);
  const gridId = useId();
  const [nearby, setNearby] = useState(false);
  const [expanded, setExpanded] = useState(true);
  const [selected, setSelected] = useState<Screenshot>();
  const [preview, setPreview] = useState<string>();
  const [applying, setApplying] = useState(false);
  const [status, setStatus] = useState('');
  const [error, setError] = useState('');
  const screenshots = useQuery({
    queryKey: ['shikimori-gallery', malId],
    queryFn: ({ signal }) => shikimoriGallery(malId!, signal),
    enabled: nearby && expanded && Boolean(malId),
    staleTime: 60 * 60 * 1000,
    retry: false,
  });
  const original = useQuery({
    queryKey: ['shikimori-original', malId, selected?.id],
    queryFn: ({ signal }) => originalScreenshot(malId!, selected!, signal),
    enabled: Boolean(malId && selected),
    staleTime: 60 * 1000,
    gcTime: 5 * 60 * 1000,
    retry: false,
  });
  const file = original.data;
  useEffect(() => {
    const element = section.current;
    if (!element || typeof IntersectionObserver !== 'function') { setNearby(true); return; }
    const observer = new IntersectionObserver(entries => {
      if (entries.some(entry => entry.isIntersecting)) { setNearby(true); observer.disconnect(); }
    }, { rootMargin: '300px' });
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  useEffect(() => { setSelected(undefined); }, [malId]);
  useEffect(() => {
    if (!file) { setPreview(undefined); return; }
    const url = URL.createObjectURL(file);
    setPreview(url);
    return () => URL.revokeObjectURL(url);
  }, [file]);

  async function apply(target: 'app' | 'desktop') {
    if (!file || applying) return;
    setError('');
    setStatus('');
    setApplying(true);
    let asset: AppearanceAssetRef | undefined;
    try {
      if (target === 'app') {
        asset = stageAppearanceImage(file, userId);
        await savePatch({ themes: { [themeId]: { background: { type: 'image', asset, fit: 'cover', position: 'center' } } } });
        setStatus(t('stills.appSet', 'App wallpaper set.'));
      } else {
        const setter = window.electron?.setDesktopWallpaper;
        if (!setter) return;
        const result = await setter(await desktopPng(file));
        if (result.cancelled) return;
        if (!result.success) throw new Error(result.error);
        setStatus(t('stills.desktopSet', 'Desktop wallpaper set.'));
      }
    } catch (failure) {
      discardStagedAppearanceAsset(asset);
      setError(failure instanceof Error && failure.message ? failure.message : t('stills.error', 'Could not set the wallpaper.'));
    } finally {
      setApplying(false);
    }
  }

  function resetMessages() { setStatus(''); setError(''); }

  return (
    <section ref={section} className="space-y-4 py-3" aria-labelledby={`${gridId}-heading`}>
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <h2 id={`${gridId}-heading`} className="flex items-center gap-2 font-display text-xl font-semibold sm:text-2xl">
            <span aria-hidden className="h-6 w-1 rounded-full bg-primary" />
            {t('stills.screenshots', 'Screenshots')}
          </h2>
          {screenshots.data && (
            <span className="inline-flex items-center gap-1 rounded-full border border-border bg-muted/55 px-2.5 py-1.5 text-xs tabular-nums text-muted-foreground"
              aria-label={t('stills.count', '{{count}} screenshots', { count: screenshots.data.length })}>
              <Camera className="h-3.5 w-3.5" aria-hidden /> {screenshots.data.length}
            </span>
          )}
        </div>
        <Button type="button" variant="outline" size="sm" className="gap-2 rounded-full"
          onClick={() => setExpanded(value => !value)} aria-expanded={expanded} aria-controls={gridId}>
          {expanded ? <EyeOff className="h-4 w-4" aria-hidden /> : <Eye className="h-4 w-4" aria-hidden />}
          {expanded ? t('stills.hide', 'Hide') : t('stills.show', 'Show')}
        </Button>
      </div>
      {expanded && <div id={gridId} className="space-y-3">
        {screenshots.isLoading && <p role="status" className="text-sm text-muted-foreground">{t('stills.loading', 'Loading screenshots…')}</p>}
        {screenshots.isError && <div className="flex items-center gap-3 text-sm">
          <span role="status">{t('stills.unavailable', 'Shikimori screenshots are unavailable.')}</span>
          <Button type="button" size="sm" variant="outline" onClick={() => void screenshots.refetch()}>{t('stills.retry', 'Retry')}</Button>
        </div>}
        {(!malId || screenshots.data?.length === 0) && <p className="text-sm text-muted-foreground">{t('stills.noScreenshots', 'No Shikimori screenshots for this title.')}</p>}
        {screenshots.data && screenshots.data.length > 0 && (
          <ScrollableRows key={malId} label={t('stills.scrollArea', 'Screenshot gallery')}
            className="anime-stills-grid grid grid-cols-2 items-start gap-2.5 sm:grid-cols-3 lg:grid-cols-4">
            {screenshots.data.map((image, index) => (
              <button key={image.id} type="button"
                aria-label={t('stills.previewNumber', 'Preview screenshot {{number}}', { number: index + 1 })}
                onClick={() => { resetMessages(); setSelected(image); }}
                className="aspect-video overflow-hidden rounded-xl border border-border/80 bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary">
                <img src={image.preview} alt="" loading="lazy" decoding="async" referrerPolicy="no-referrer" className="h-full w-full object-cover" />
              </button>
            ))}
          </ScrollableRows>
        )}
      </div>}
      <Dialog open={!!selected} onOpenChange={open => {
        if (!open && !applying) { setSelected(undefined); resetMessages(); }
      }}>
        <DialogContent className="max-w-4xl">
          <DialogTitle>{t('stills.preview', 'Wallpaper preview')}</DialogTitle>
          <DialogDescription>{title}</DialogDescription>
          {(preview || selected?.preview) && <img src={preview || selected?.preview} alt="" className="max-h-[60dvh] w-full rounded-xl bg-black object-contain" />}
          {original.isLoading && !!selected && <p role="status" className="text-sm text-muted-foreground">{t('stills.loadingOriginal', 'Loading full-size image…')}</p>}
          {original.isError && !!selected && <Button type="button" variant="outline" size="sm" onClick={() => void original.refetch()}>{t('stills.retryOriginal', 'Retry full-size image')}</Button>}
          <div className="flex flex-wrap gap-2">
            <Button type="button" disabled={!file || applying} onClick={() => void apply('app')}>{t('stills.setApp', 'Set as App Wallpaper')}</Button>
            {window.electron?.setDesktopWallpaper && <Button type="button" variant="outline" disabled={!file || applying} onClick={() => void apply('desktop')}>
              {t('stills.setDesktop', 'Set as Desktop Wallpaper')}
            </Button>}
            {preview && file && <Button asChild variant="outline">
              <a href={preview} download={file.name}>{t('stills.download', 'Download image')}</a>
            </Button>}
          </div>
          {applying && <p role="status">{t('stills.applying', 'Setting wallpaper…')}</p>}
          {status && <p role="status">{status}</p>}
          {error && <p role="alert" className="text-destructive">{error}</p>}
        </DialogContent>
      </Dialog>
    </section>
  );
}
