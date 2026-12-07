import { useLayoutEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { useFoldableViewport } from '../../hooks/ui/useFoldableViewport';
import { foldableWatchColumns } from '../../lib/foldableWatchLayout';
import './foldable-watch.css';

export function FoldableWatchLayout({ className, children }: { className?: string; children: ReactNode }) {
  const foldable = useFoldableViewport();
  const ref = useRef<HTMLDivElement>(null);
  const [columns, setColumns] = useState<ReturnType<typeof foldableWatchColumns>>(null);
  const [paneWidth, setPaneWidth] = useState<number>();
  useLayoutEffect(() => {
    const root = ref.current;
    if (!root) return;
    const measure = () => {
      const rect = root.getBoundingClientRect();
      const next = foldableWatchColumns(foldable, rect);
      setColumns(previous => JSON.stringify(previous) === JSON.stringify(next) ? previous : next);
      setPaneWidth(foldable?.axis === 'horizontal' ? Math.max(0, foldable.primary.left + foldable.primary.width - rect.left - 12) : undefined);
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(root);
    return () => observer.disconnect();
  }, [foldable]);
  const style = columns ? {
    '--watch-first-pane': `${columns.first}px`, '--watch-second-pane': `${columns.second}px`, '--watch-hinge-gap': `${columns.gap}px`,
  } as CSSProperties : foldable?.axis === 'horizontal' ? {
    maxWidth: paneWidth == null ? undefined : `${paneWidth}px`,
  } : undefined;
  return <div ref={ref} className="min-w-0"><div className={className} data-foldable-watch={columns ? 'split' : foldable?.axis === 'horizontal' ? 'stacked' : undefined} style={style}>{children}</div></div>;
}
