import { useCallback, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { cn } from '@/lib/utils';
import './scrollable-rows.css';

export function ScrollableRows({ children, className, label, role = 'region' }: {
  children: ReactNode;
  className: string;
  label: string;
  role?: 'region' | 'group';
}) {
  const frame = useRef<HTMLDivElement>(null);
  const viewport = useRef<HTMLDivElement>(null);
  const [hasMoreBelow, setHasMoreBelow] = useState(false);
  const updatePreview = useCallback(() => {
    const area = viewport.current;
    setHasMoreBelow(Boolean(area && area.scrollHeight - area.clientHeight - Math.max(0, area.scrollTop) > 1));
  }, []);

  useLayoutEffect(() => {
    const area = viewport.current;
    if (!area) return;
    const cards = Array.from(area.children);
    const measure = () => {
      let row = 0;
      let previousTop = -1;
      let height = '';
      let previewHeight = 0;
      for (const card of cards) {
        if (!(card instanceof HTMLElement) || card.offsetHeight === 0 || card.offsetTop === previousTop) continue;
        previousTop = card.offsetTop;
        if (++row !== 3) continue;
        previewHeight = Math.min(48, card.offsetHeight * 0.3);
        height = `${previousTop + previewHeight}px`;
        break;
      }
      if (area.style.maxHeight !== height) area.style.maxHeight = height;
      frame.current?.style.setProperty('--scrollable-rows-preview-height', `${previewHeight}px`);
      updatePreview();
    };
    measure();
    if (typeof ResizeObserver === 'function') {
      let scheduledFrame: number | undefined;
      const observer = new ResizeObserver(() => {
        if (scheduledFrame !== undefined) return;
        scheduledFrame = requestAnimationFrame(() => {
          scheduledFrame = undefined;
          measure();
        });
      });
      observer.observe(area);
      for (const card of cards) observer.observe(card);
      return () => {
        observer.disconnect();
        if (scheduledFrame !== undefined) cancelAnimationFrame(scheduledFrame);
      };
    }
    window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [children, updatePreview]);

  return (
    <div ref={frame} className="scrollable-rows">
      <div ref={viewport} className={cn('scrollable-rows-viewport', className)} role={role}
        aria-label={label} tabIndex={0} onScroll={updatePreview}>
        {children}
      </div>
      {hasMoreBelow && <div className="scrollable-rows-preview" aria-hidden="true" />}
    </div>
  );
}
