import { createContext, useLayoutEffect, useRef, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';
import './miniplayer.css';
import { PlaybackDiagnostics } from './PlaybackDiagnostics';

export const WatchRouteActiveContext = createContext<boolean | null>(null);

export function PlaybackSurface({ children }: { children: ReactNode }) {
  const anchor = useRef<HTMLDivElement>(null);
  const [stage] = useState(() => {
    const element = document.createElement('div');
    element.dataset.playbackStage = '';
    return element;
  });
  useLayoutEffect(() => {
    anchor.current?.append(stage);
    return () => { stage.remove(); };
  }, [stage]);
  return <div ref={anchor} data-playback-anchor>{createPortal(<PlaybackDiagnostics>{children}</PlaybackDiagnostics>, stage)}</div>;
}
