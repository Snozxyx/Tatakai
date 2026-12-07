import { useEffect, useLayoutEffect, useRef, useState } from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { motion } from 'framer-motion';
import { useTranslation } from 'react-i18next';
import { ChevronLeft, ChevronRight, Download, ExternalLink, Loader2, Minus, Pause, Play, Plus, Save, X } from 'lucide-react';
import { useMotionPreference } from '@/hooks/ui/useMotionPreference';
import { optimizedImageUrl } from '@/lib/media/imageUrl';
import { fitLightboxMedia, isVideoMedia, lightboxOriginTransform, lightboxSwipeAction, zoomLightbox, type LightboxRect, type LightboxTransform } from '@/lib/media/lightbox';
import type { LightboxImage } from './ImageLightbox';

interface Props {
  images: LightboxImage[];
  index: number;
  open: boolean;
  origin?: LightboxRect | null;
  originIndex: number;
  opener?: HTMLElement | null;
  source?: HTMLElement | null;
  onOpenChange(open: boolean): void;
  onIndexChange(index: number): void;
  onDownload(): void;
  onExternal(): void;
  onSave?: () => void;
  busy: boolean;
}
const identity: LightboxTransform = { x: 0, y: 0, scale: 1 };
type Gesture = { id: number; startX: number; startY: number; transform: LightboxTransform; axis?: 'x' | 'y' };
type Pinch = { distance: number; transform: LightboxTransform; cx: number; cy: number };

// Stable component identity keeps keyboard focus while media loads or zoom changes.
function Tool({ icon: Icon, label, action, disabled, buttonRef }: { icon: typeof X; label: string; action(): void; disabled?: boolean; buttonRef?: React.Ref<HTMLButtonElement> }) {
  return <button ref={buttonRef} type="button" aria-label={label} title={label} disabled={disabled} onClick={action} className="flex h-9 w-9 items-center justify-center disabled:opacity-40 disabled:cursor-not-allowed"><Icon className="size-[18px]" aria-hidden="true" /></button>;
}

/** Morpher's spatial media transition is independent from image zoom and pan. */
export function MorpherLightboxViewer({ images, index, open, origin, originIndex, opener, source, onOpenChange, onIndexChange, onDownload, onExternal, onSave, busy }: Props) {
  const { t } = useTranslation();
  const reduced = useMotionPreference();
  const [present, setPresent] = useState(open);
  const visible = open || present;
  const [transform, setTransform] = useState<LightboxTransform>(identity);
  const [swipe, setSwipe] = useState({ x: 0, y: 0 });
  const [interacting, setInteracting] = useState(false);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  const [originalFallback, setOriginalFallback] = useState(false);
  const [paused, setPaused] = useState(false);
  const [retry, setRetry] = useState(0);
  const [natural, setNatural] = useState({ width: 0, height: 0 });
  const [bounds, setBounds] = useState<LightboxRect>({ left: 16, top: 64, width: typeof window === 'undefined' ? 640 : Math.max(1, window.innerWidth - 32), height: typeof window === 'undefined' ? 480 : Math.max(1, window.innerHeight - 80) });
  const stage = useRef<HTMLDivElement>(null);
  const closeButton = useRef<HTMLButtonElement>(null);
  const wasVisible = useRef(false);
  const video = useRef<HTMLVideoElement>(null);
  const gesture = useRef<Gesture | null>(null);
  const pinch = useRef<Pinch | null>(null);
  const pointers = useRef(new Map<number, { x: number; y: number }>());
  const suppressClick = useRef(false);
  const suppressTimer = useRef<number>();
  const current = images[index];
  const videoMedia = isVideoMedia(current);
  // Animated formats always use original bytes, including video-backed GIFs.
  const animated = current?.kind === 'gif' || videoMedia || /\.(?:gif|webp|avif)(?:[?#]|$)/i.test(current?.url || '');
  const cached = current && !animated ? optimizedImageUrl(current.url, null) || current.url : current?.url;
  const src = originalFallback ? current?.url : cached;
  const fitted = fitLightboxMedia(bounds, current?.width || natural.width, current?.height || natural.height);
  const originRect = index === originIndex ? source?.isConnected ? source.getBoundingClientRect() : source ? null : origin : null;
  const departure = lightboxOriginTransform(originRect, bounds, fitted);
  const enter = reduced ? { x: 0, y: 0, scaleX: 1, scaleY: 1, opacity: 1 } : departure;

  useEffect(() => {
    if (open) { setPresent(true); return; }
    if (!present) return;
    const timer = window.setTimeout(() => setPresent(false), reduced ? 0 : 200);
    return () => window.clearTimeout(timer);
  }, [open, present, reduced]);
  useEffect(() => {
    if (visible) { wasVisible.current = true; return; }
    if (!wasVisible.current) return;
    wasVisible.current = false;
    // The focus scope performs its own deferred cleanup after the exit animation.
    // Restore after that cleanup, while respecting another modal opened meanwhile.
    const frame = requestAnimationFrame(() => {
      const active = document.activeElement;
      const activeDialog = active instanceof Element ? active.closest('[role="dialog"]') : null;
      if (opener?.isConnected && (!activeDialog || activeDialog.contains(opener))) opener.focus({ preventScroll: true });
    });
    return () => cancelAnimationFrame(frame);
  }, [visible, opener]);
  useEffect(() => {
    setTransform(identity); setSwipe({ x: 0, y: 0 }); setInteracting(false);
    setLoading(true); setFailed(false); setOriginalFallback(false); setNatural({ width: 0, height: 0 }); setPaused(false);
    gesture.current = null; pinch.current = null; pointers.current.clear();
  }, [current?.url, open]);
  useEffect(() => () => { window.clearTimeout(suppressTimer.current); }, []);
  useLayoutEffect(() => {
    if (!visible || !stage.current) return;
    const element = stage.current;
    const measure = () => {
      const rect = element.getBoundingClientRect(), style = getComputedStyle(element);
      const left = parseFloat(style.paddingLeft) || 0, right = parseFloat(style.paddingRight) || 0;
      const top = parseFloat(style.paddingTop) || 0, bottom = parseFloat(style.paddingBottom) || 0;
      setBounds({ left: rect.left + left, top: rect.top + top, width: Math.max(1, rect.width - left - right), height: Math.max(1, rect.height - top - bottom) });
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? undefined : new ResizeObserver(measure);
    observer?.observe(element); window.addEventListener('resize', measure);
    return () => { observer?.disconnect(); window.removeEventListener('resize', measure); };
  }, [visible]);
  useEffect(() => {
    const element = video.current;
    if (!element) return;
    if (!open || paused) element.pause();
    else void element.play().catch(() => setPaused(true));
    return () => element.pause();
  }, [open, paused, current?.url, videoMedia]);

  const go = (delta: number) => {
    if (images.length > 1) onIndexChange((index + delta + images.length) % images.length);
  };
  const zoom = (factor: number, x = 0, y = 0) => setTransform(value => zoomLightbox(value, factor, x, y));
  const focal = (x: number, y: number) => ({ x: x - bounds.left - bounds.width / 2, y: y - bounds.top - bounds.height / 2 });
  const blockClick = () => { suppressClick.current = true; window.clearTimeout(suppressTimer.current); suppressTimer.current = window.setTimeout(() => { suppressClick.current = false; }, 400); };
  const pointerDown = (event: React.PointerEvent<HTMLDivElement>) => {
    if ((event.target as Element).closest('button') || (event.pointerType !== 'touch' && transform.scale === 1)) return;
    event.currentTarget.setPointerCapture(event.pointerId);
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    setInteracting(true);
    if (pointers.current.size === 2) {
      const [a, b] = [...pointers.current.values()], center = focal((a.x + b.x) / 2, (a.y + b.y) / 2);
      pinch.current = { distance: Math.max(1, Math.hypot(b.x - a.x, b.y - a.y)), transform, cx: center.x, cy: center.y };
      gesture.current = null; blockClick();
    } else if (pointers.current.size === 1) gesture.current = { id: event.pointerId, startX: event.clientX, startY: event.clientY, transform };
  };
  const pointerMove = (event: React.PointerEvent<HTMLDivElement>) => {
    if (!pointers.current.has(event.pointerId)) return;
    pointers.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    if (pinch.current && pointers.current.size >= 2) {
      const [a, b] = [...pointers.current.values()], start = pinch.current;
      const next = zoomLightbox(start.transform, Math.hypot(b.x - a.x, b.y - a.y) / start.distance, start.cx, start.cy);
      setTransform(next); return;
    }
    const start = gesture.current;
    if (!start || start.id !== event.pointerId) return;
    const dx = event.clientX - start.startX, dy = event.clientY - start.startY;
    if (Math.abs(dx) + Math.abs(dy) > 8) blockClick();
    if (start.transform.scale > 1) setTransform({ ...start.transform, x: start.transform.x + dx, y: start.transform.y + dy });
    else if (!reduced) {
      if (!start.axis && Math.abs(dx) + Math.abs(dy) > 8) start.axis = Math.abs(dx) > Math.abs(dy) ? 'x' : 'y';
      setSwipe({ x: start.axis === 'x' ? dx : 0, y: start.axis === 'y' ? dy : 0 });
    }
  };
  const pointerEnd = (event: React.PointerEvent<HTMLDivElement>, cancelled = false) => {
    pointers.current.delete(event.pointerId);
    if (pinch.current) {
      pinch.current = null;
      const remaining = [...pointers.current.entries()][0];
      gesture.current = remaining ? { id: remaining[0], startX: remaining[1].x, startY: remaining[1].y, transform } : null;
    } else if (gesture.current?.id === event.pointerId) {
      const start = gesture.current;
      const action = cancelled ? null : lightboxSwipeAction(event.clientX - start.startX, event.clientY - start.startY, start.transform.scale, images.length > 1);
      if (action === 'close') onOpenChange(false);
      else if (action === 'next') go(1);
      else if (action === 'previous') go(-1);
      gesture.current = null;
    }
    setSwipe({ x: 0, y: 0 }); setInteracting(pointers.current.size > 0);
  };
  const resetMedia = () => { setFailed(false); setLoading(true); setOriginalFallback(false); setRetry(value => value + 1); };
  const error = () => {
    if (cached !== current?.url && !originalFallback) { setOriginalFallback(true); return; }
    setFailed(true); setLoading(false);
  };

  return <DialogPrimitive.Root open={open} onOpenChange={value => { if (!value) onOpenChange(false); }}>
    {visible && <DialogPrimitive.Portal forceMount>
      <DialogPrimitive.Overlay forceMount data-state={open ? 'open' : 'closed'} className="morpher-lightbox-backdrop fixed inset-0 z-[160]" />
      <DialogPrimitive.Content forceMount className="morpher-lightbox fixed inset-0 z-[170] flex flex-col outline-none" data-state={open ? 'open' : 'closed'} aria-describedby={undefined}
        style={{ pointerEvents: open ? 'auto' : 'none' }}
        onOpenAutoFocus={event => { event.preventDefault(); closeButton.current?.focus(); }}
        onCloseAutoFocus={event => { if (opener?.isConnected) { event.preventDefault(); opener.focus(); } }}
        onKeyDown={event => {
          if (event.key === 'ArrowLeft') { event.preventDefault(); go(-1); }
          else if (event.key === 'ArrowRight') { event.preventDefault(); go(1); }
          else if (event.key === '+' || event.key === '=') { event.preventDefault(); zoom(1.4); }
          else if (event.key === '-' || event.key === '_') { event.preventDefault(); zoom(1 / 1.4); }
          else if (event.key === '0') { event.preventDefault(); setTransform(identity); }
        }}>
        <DialogPrimitive.Title className="sr-only">{t('morpher.viewerTitle')}</DialogPrimitive.Title>
        <div className="morpher-lightbox-bar relative z-10 flex items-center justify-between gap-3">
          <span className="text-xs tabular-nums text-white/70">{images.length > 1 ? `${index + 1} / ${images.length}` : ''}</span>
          <div className="morpher-lightbox-tools flex items-center">
            <Tool icon={Minus} label={t('morpher.zoomOut')} action={() => zoom(1 / 1.4)} disabled={transform.scale <= 1} />
            <Tool icon={Plus} label={t('morpher.zoomIn')} action={() => zoom(1.4)} disabled={transform.scale >= 8} />
            {videoMedia && <Tool icon={paused ? Play : Pause} label={t(paused ? 'morpher.resumeAnimation' : 'morpher.pauseAnimation')} action={() => setPaused(value => !value)} />}
            <Tool icon={busy ? Loader2 : Download} label={t('morpher.download')} action={onDownload} disabled={busy} />
            <Tool icon={ExternalLink} label={t('morpher.openOriginal')} action={onExternal} />
            {onSave && <Tool icon={Save} label={t(videoMedia && current?.kind === 'gif' ? 'morpher.saveGif' : 'morpher.saveImage')} action={onSave} disabled={busy} />}
            <Tool icon={X} label={t('common.close')} action={() => onOpenChange(false)} buttonRef={closeButton} />
          </div>
        </div>
        <div ref={stage} className="morpher-lightbox-stage relative flex flex-1 items-center justify-center overflow-hidden"
          onWheel={event => { event.preventDefault(); const point = focal(event.clientX, event.clientY); zoom(event.deltaY < 0 ? 1.15 : 1 / 1.15, point.x, point.y); }}
          onPointerDown={pointerDown} onPointerMove={pointerMove} onPointerUp={event => pointerEnd(event)} onPointerCancel={event => pointerEnd(event, true)}
          onClick={event => { if (!suppressClick.current && event.target === event.currentTarget) onOpenChange(false); }}>
          {failed ? <div className="morpher-media-status" role="alert"><span>{t('morpher.mediaFailed')}</span><button type="button" onClick={resetMedia}>{t('morpher.retry')}</button></div> : current && <motion.div key={`${current.url}:${retry}`} className="morpher-media-motion" style={{ width: fitted.width, height: fitted.height }}
            initial={enter} animate={open ? { x: swipe.x, y: swipe.y, scaleX: 1, scaleY: 1, opacity: 1 } : reduced ? { opacity: 0 } : departure}
            transition={{ duration: reduced || interacting ? 0 : open ? .3 : .2, ease: [.22, 1, .36, 1] }}>
            {videoMedia ? <video ref={video} src={current.url} poster={current.poster} autoPlay={open && !paused} muted loop playsInline preload="metadata" aria-label={current.alt || t('app.gif_758f6c93')}
              onLoadedData={event => { setLoading(false); setNatural({ width: event.currentTarget.videoWidth, height: event.currentTarget.videoHeight }); }} onError={error}
              style={{ transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`, transition: interacting || reduced ? 'none' : 'transform 120ms ease-out' }} className="h-full w-full object-contain" />
              : <img data-image-original src={src} alt={current.alt || ''} draggable={false}
                onLoad={event => { setLoading(false); setNatural({ width: event.currentTarget.naturalWidth, height: event.currentTarget.naturalHeight }); }} onError={error}
                onDoubleClick={() => setTransform(value => value.scale > 1 ? identity : { x: 0, y: 0, scale: 2 })}
                style={{ transform: `translate(${transform.x}px, ${transform.y}px) scale(${transform.scale})`, transition: interacting || reduced ? 'none' : 'transform 120ms ease-out', cursor: transform.scale > 1 ? 'grab' : 'zoom-in' }} className="h-full w-full select-none object-contain" />}
          </motion.div>}
          {loading && !failed && <div className="morpher-media-status pointer-events-none absolute inset-0 justify-center" role="status"><Loader2 className={reduced ? 'size-5' : 'size-5 animate-spin'} aria-hidden="true" /><span className="sr-only">{t('morpher.loadingMedia')}</span></div>}
          {images.length > 1 && <>
            <button type="button" onClick={() => go(-1)} aria-label={t('morpher.previousImage')} className="absolute left-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white"><ChevronLeft /></button>
            <button type="button" onClick={() => go(1)} aria-label={t('morpher.nextImage')} className="absolute right-3 top-1/2 grid h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-black/40 text-white"><ChevronRight /></button>
          </>}
        </div>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>}
  </DialogPrimitive.Root>;
}
