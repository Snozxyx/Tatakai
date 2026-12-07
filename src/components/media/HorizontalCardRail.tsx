import { Children, useCallback, useId, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { ChevronLeft, ChevronRight } from 'lucide-react';
import { useTranslation } from 'react-i18next';
import { Button } from '@/components/ui/button';
import { useMotionPreference } from '@/hooks/ui/useMotionPreference';
import './horizontal-card-rail.css';

export function HorizontalCardRail({ label, children, wide = false }: {
  label: string;
  children: ReactNode;
  wide?: boolean;
}) {
  const { t } = useTranslation();
  const reducedMotion = useMotionPreference();
  const trackId = useId();
  const track = useRef<HTMLDivElement>(null);
  const [edges, setEdges] = useState({ back: false, forward: false });
  const cards = Children.toArray(children);

  const updateEdges = useCallback(() => {
    const row = track.current;
    if (!row) return;
    const position = Math.abs(row.scrollLeft);
    const back = position > 1;
    const forward = row.scrollWidth - row.clientWidth - position > 1;
    setEdges(previous => previous.back === back && previous.forward === forward ? previous : { back, forward });
  }, []);

  useLayoutEffect(() => {
    const row = track.current;
    if (!row) return;
    updateEdges();
    if (typeof ResizeObserver === 'function') {
      const observer = new ResizeObserver(updateEdges);
      observer.observe(row);
      return () => observer.disconnect();
    }
    window.addEventListener('resize', updateEdges);
    return () => window.removeEventListener('resize', updateEdges);
  }, [cards.length, updateEdges, wide]);

  const move = (direction: number) => {
    const row = track.current;
    if (!row) return;
    const flow = getComputedStyle(row).direction === 'rtl' ? -1 : 1;
    const [first, second] = Array.from(row.children);
    const step = first && second ? Math.abs(second.getBoundingClientRect().left - first.getBoundingClientRect().left) : row.clientWidth;
    const amount = step * Math.max(1, Math.floor(row.clientWidth / step));
    row.scrollBy({ left: direction * flow * amount, behavior: reducedMotion ? 'instant' : 'smooth' });
  };

  const canScroll = edges.back || edges.forward;
  if (cards.length === 0) return null;
  return (
    <div className="horizontal-card-rail min-w-0" data-wide={wide || undefined}>
      <div className="relative">
        <div ref={track} id={trackId} role="group" aria-label={label} tabIndex={canScroll ? 0 : undefined}
          className="horizontal-card-rail-track focus-visible:outline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-primary"
          onScroll={updateEdges}>
          {cards.map(card => (
            <div key={typeof card === 'object' && 'key' in card ? card.key : String(card)}
              className="horizontal-card-rail-item flex min-w-0 shrink-0 [&>*]:min-w-0 [&>*]:w-full">
              {card}
            </div>
          ))}
        </div>
        {edges.forward && <div className="horizontal-card-rail-preview" aria-hidden="true" />}
      </div>
      {canScroll && (
        <div className="mt-2 flex justify-end gap-2">
          <Button type="button" variant="outline" size="icon" className="size-9 rounded-full"
            aria-label={t('ui.carouselPrevious')} aria-controls={trackId} disabled={!edges.back} onClick={() => move(-1)}>
            <ChevronLeft aria-hidden="true" className="size-4 rtl:rotate-180" />
          </Button>
          <Button type="button" variant="outline" size="icon" className="size-9 rounded-full"
            aria-label={t('ui.carouselNext')} aria-controls={trackId} disabled={!edges.forward} onClick={() => move(1)}>
            <ChevronRight aria-hidden="true" className="size-4 rtl:rotate-180" />
          </Button>
        </div>
      )}
    </div>
  );
}
