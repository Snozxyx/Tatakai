import { useEffect, useRef, useState, type ReactEventHandler } from 'react';
import { useLightbox } from './ImageLightbox';
import { isVideoMedia } from '@/lib/media/lightbox';

/** GIF video previews stop off screen and while the full-screen viewer owns playback. */
export function MediaThumbnail({ src, originalUrl = src, kind, poster, alt = '', className, onError }: {
  src: string; originalUrl?: string; kind?: 'image' | 'gif' | 'video'; poster?: string;
  alt?: string; className?: string; onError?: ReactEventHandler<HTMLImageElement | HTMLVideoElement>;
}) {
  const ref = useRef<HTMLVideoElement>(null);
  const [visible, setVisible] = useState(true);
  const { isOpen } = useLightbox();
  const video = isVideoMedia({ url: originalUrl, kind });
  useEffect(() => {
    if (!video || !ref.current || typeof IntersectionObserver === 'undefined') return;
    const observer = new IntersectionObserver(([entry]) => setVisible(entry.isIntersecting), { threshold: .01 });
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [video, originalUrl]);
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    if (visible && !isOpen) void element.play().catch(() => undefined);
    else element.pause();
    return () => element.pause();
  }, [video, visible, isOpen, originalUrl]);
  if (video) return <video ref={ref} src={originalUrl} poster={poster} autoPlay={visible && !isOpen} muted loop playsInline preload="metadata" aria-label={alt || 'GIF'} className={className} onError={onError} />;
  return <img src={kind === 'gif' ? originalUrl : src} alt={alt} loading="lazy" decoding="async" className={className} onError={onError} />;
}
