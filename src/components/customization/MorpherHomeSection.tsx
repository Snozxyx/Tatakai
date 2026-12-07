import { useLayoutEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { morpherCollectionColumns, morpherLastRowStart, type MorpherCollectionLayout } from '@/lib/morpherHomeLayout';

const collectionSelector = '[data-card-collection], [data-mobile-home-rail], [data-mobile-poster-grid], [data-mobile-trending-grid]';

/** Peekable uses display: contents, so its children are the actual grid items. */
function collectionItems(collection: HTMLElement): HTMLElement[] {
  return [...collection.children].flatMap(child => {
    if (!(child instanceof HTMLElement)) return [];
    const display = getComputedStyle(child).display;
    if (display === 'none') return [];
    return display === 'contents' ? collectionItems(child) : [child];
  });
}

export function MorpherHomeSection({ id, collection, layout, cardWidth, gap, children }: { id: string; collection?: boolean; layout?: MorpherCollectionLayout; cardWidth?: number; gap?: number; children: ReactNode }) {
  const root = useRef<HTMLDivElement>(null);
  useLayoutEffect(() => {
    const host = root.current;
    if (!host || !collection) return;
    const collections = new Set<HTMLElement>();
    const items = new Set<HTMLElement>();
    let frame = 0;
    const resize = new ResizeObserver(schedule);
    function schedule() {
      if (!frame) frame = requestAnimationFrame(fit);
    }
    function fit() {
      frame = 0;
      for (const row of host!.querySelectorAll<HTMLElement>(collectionSelector)) {
        // Nested section wrappers own their layouts; never resize a card's contents.
        if (row.closest('[data-home-section]') !== host || row.parentElement?.closest(collectionSelector)) continue;
        if (!collections.has(row)) { collections.add(row); resize.observe(row); }
        const cards = collectionItems(row);
        const computed = getComputedStyle(row);
        const footprint = row.querySelector('[data-card-format="resume"]') ? 'resume' : row.querySelector('[data-card-format="episode"]') ? 'episode' : 'poster';
        const minimum = parseFloat(computed.getPropertyValue(footprint === 'poster' ? '--section-card-width' : `--morpher-${footprint}-width`)) || (footprint === 'resume' ? 320 : footprint === 'episode' ? 260 : 172);
        const gap = parseFloat(computed.getPropertyValue('--section-gap')) || 16;
        const width = row.clientWidth - (parseFloat(computed.paddingLeft) || 0) - (parseFloat(computed.paddingRight) || 0);
        const mode = row.hasAttribute('data-fixed-card-row') ? 'shelf' : layout || (computed.display === 'grid' ? 'grid' : 'shelf');
        const columns = morpherCollectionColumns(cards.length, width, minimum, gap, mode);
        row.dataset.morpherCollection = mode;
        row.style.setProperty('--morpher-columns', String(columns));
        const last = mode === 'grid' ? morpherLastRowStart(cards.length, columns) : undefined;
        cards.forEach((card, index) => {
          items.add(card);
          card.dataset.morpherItem = footprint;
          if (last?.index === index) card.style.setProperty('--morpher-card-start', String(last.column));
          else card.style.removeProperty('--morpher-card-start');
        });
      }
    }
    const mutations = new MutationObserver(schedule);
    mutations.observe(host, { childList: true, subtree: true });
    resize.observe(host);
    fit();
    return () => {
      resize.disconnect(); mutations.disconnect(); cancelAnimationFrame(frame);
      collections.forEach(row => { delete row.dataset.morpherCollection; row.style.removeProperty('--morpher-columns'); });
      items.forEach(card => { delete card.dataset.morpherItem; card.style.removeProperty('--morpher-card-start'); });
    };
  }, [collection, layout, cardWidth, gap]);
  const style = { '--section-card-width': cardWidth == null ? undefined : `${cardWidth}px`, '--section-gap': gap == null ? undefined : `${gap}px` } as CSSProperties;
  return <div ref={root} className="morpher-home-section" data-home-section={id} style={style}>{children}</div>;
}
