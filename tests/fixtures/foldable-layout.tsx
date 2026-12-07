import React, { useEffect, useLayoutEffect, useRef, useState, type CSSProperties } from 'react';
import { createRoot } from 'react-dom/client';
import '@/index.css';
import { FoldableWatchLayout } from '@/components/watch/FoldableWatchLayout';
import { WATCH_GRID_CLASS, WATCH_EPISODE_PANEL_CLASS, watchPlayerColumnClass } from '@/components/watch/watchLayout';
import { useFoldableViewport } from '@/hooks/ui/useFoldableViewport';
import { useIsMobile } from '@/hooks/ui/use-mobile';
import { foldableReaderBounds, foldableSheetBounds, usableViewportRect } from '@/lib/viewportSegments';
import '@/components/reader/reader-chrome.css';
import { useReaderLayoutAnchor } from '@/pages/manga/hooks/useReaderLayoutAnchor';
import '@/components/reader/foldable-reader.css';
import '@/components/video/mobile-player.css';

function Fixture() {
  const foldable = useFoldableViewport();
  const phone = useIsMobile();
  const mode = new URLSearchParams(location.search).get('mode') ?? 'watch';
  useEffect(() => {
    if (mode !== 'fullscreen') return;
    document.body.classList.add('mobile-player-fullscreen');
    return () => document.body.classList.remove('mobile-player-fullscreen');
  }, [mode]);
  const video = useRef<HTMLVideoElement>(null);
  const scroll = useRef<HTMLDivElement>(null);
  const [height, setHeight] = useState(600);
  useReaderLayoutAnchor(scroll, 'chapter-4', `${foldable?.primary.width}:${height}`, mode === 'reader');
  useLayoutEffect(() => {
    const measure = () => setHeight(Math.max(0, (foldable ? foldable.primary.top + foldable.primary.height : innerHeight) - (scroll.current?.getBoundingClientRect().top ?? 0)));
    measure(); window.addEventListener('resize', measure);
    return () => window.removeEventListener('resize', measure);
  }, [foldable]);
  useEffect(() => {
    if (!video.current || !HTMLCanvasElement.prototype.captureStream) return;
    const canvas = document.createElement('canvas'); canvas.width = 320; canvas.height = 180;
    const context = canvas.getContext('2d')!;
    const stream = canvas.captureStream(10);
    video.current.srcObject = stream;
    void video.current.play();
    let frame = 0;
    const timer = window.setInterval(() => {
      context.fillStyle = '#241b25'; context.fillRect(0, 0, 320, 180);
      context.fillStyle = '#ef91ac'; context.font = '22px sans-serif'; context.fillText(`Episode 4 · ${frame++}`, 40, 90);
    }, 100);
    return () => { clearInterval(timer); stream.getTracks().forEach(track => track.stop()); };
  }, []);
  const primary = foldable?.primary;
  const compact = phone || Boolean(primary && primary.width < 768);
  const visible = window.visualViewport;
  const usable = usableViewportRect({ left: visible?.offsetLeft ?? 0, top: visible?.offsetTop ?? 0, width: visible?.width ?? innerWidth, height: visible?.height ?? innerHeight }, foldable);
  const playerStyle = { '--player-viewport-left': `${usable.left}px`, '--player-viewport-top': `${usable.top}px`, '--player-viewport-width': `${usable.width}px`, '--player-viewport-height': `${usable.height}px` } as CSSProperties;
  return <>
    {mode === 'watch' && <main className="p-4 md:p-6 md:pl-32"><FoldableWatchLayout className={`${WATCH_GRID_CLASS} xl:grid xl:grid-cols-12`}>
      <section className={watchPlayerColumnClass()} data-test-player><video ref={video} muted playsInline className="w-full aspect-video rounded-xl bg-card" /><div className="rounded-xl border border-border p-4"><h1>Episode 4</h1><button className="min-h-11">Change source</button></div></section>
      <aside className="foldable-watch-episodes xl:col-span-3"><div className={WATCH_EPISODE_PANEL_CLASS}><h2>Episodes</h2><div className="overflow-auto">{Array.from({ length: 20 }, (_, i) => <button key={i} className="block min-h-11 w-full text-left">Episode {i + 1}</button>)}</div></div></aside>
      <div className="xl:col-span-9 border border-border p-4">Episode comments</div>
    </FoldableWatchLayout><nav data-test-navigation>{phone ? 'Phone navigation' : 'Sidebar navigation'}</nav></main>}
    {mode === 'reader' && <div data-test-reader data-reader-chrome="true" data-reader-segment={foldable?.axis} data-reader-segment-compact={primary ? compact : undefined} style={foldableReaderBounds(foldable)}>
      <div className="reader-topbar sticky top-0 flex items-center gap-2 border-b border-border p-2"><button className="min-h-11 shrink-0" onClick={() => void scroll.current?.parentElement?.requestFullscreen()}>Fullscreen</button><h1 className="min-w-0 flex-1 truncate text-center">Chapter 4 · A long chapter title</h1><button className="min-h-11 shrink-0">Next</button></div>
      <div className="reader-tools fixed z-40 flex items-center gap-1 rounded-xl border border-border bg-card p-2 sm:flex-col"><button className="h-11 w-11">−</button><button className="h-11 w-11">+</button><button className="h-11 w-11">Menu</button></div>
      <div ref={scroll} data-reader-scroll className="overflow-auto" style={{ height }}><div data-page="4" style={{ height: primary ? primary.width * 10 : innerWidth * 10, background: 'linear-gradient(#302331, #a2768b)' }}>Page 4</div></div>
      <div data-test-sheet style={{ position: 'fixed', display: 'none', ...foldableSheetBounds(foldable) }}>Reader settings</div>
    </div>}
    {mode === 'fullscreen' && <div data-test-fullscreen className="video-player-container tatakai-mobile-player is-player-fullscreen" style={playerStyle}>
      <video ref={video} muted playsInline className="h-full w-full object-contain" />
      <div className="mobile-player-controls"><div className="mobile-player-bottom absolute bottom-0 w-full"><div className="flex items-center justify-between"><span>01:30 / 24:00</span><div className="flex"><button>Captions</button><button>Quality</button><button>Exit</button></div></div></div></div>
    </div>}
    <output data-test-fold style={{ display: 'none' }}>{foldable?.axis ?? 'flat'}</output>
  </>;
}
createRoot(document.getElementById('root')!).render(<Fixture />);
