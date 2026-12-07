import { useEffect, useState, type RefObject } from 'react';
import type { Anime4KMode } from '@/lib/video/anime4k/Anime4KRenderer';

export function useAnime4KRestore(videoRef: RefObject<HTMLVideoElement | null>, canvasRef: RefObject<HTMLCanvasElement | null>,
  mode: Anime4KMode, mediaKey: string | number) {
  const [ready, setReady] = useState(false);
  useEffect(() => {
    const video = videoRef.current;
    const canvas = canvasRef.current;
    setReady(false);
    if (!video || !canvas || mode === 'off') return;
    let cancelled = false;
    let renderer: import('@/lib/video/anime4k/Anime4KRenderer').Anime4KRenderer | undefined;
    let monitor = 0;
    const stop = () => { renderer?.destroy(); renderer = undefined; setReady(false); };
    void import('@/lib/video/anime4k/Anime4KRenderer').then(({ Anime4KRenderer }) => {
      if (cancelled || !Anime4KRenderer.isSupported()) return;
      renderer = new Anime4KRenderer(video, canvas);
      renderer.setDisabledCallback(stop);
      renderer.setMode(mode);
      renderer.start();
      setReady(true);
      let before = video.getVideoPlaybackQuality?.();
      monitor = window.setInterval(() => {
        const sample = video.getVideoPlaybackQuality?.();
        if (sample && before) {
          const decoded = sample.totalVideoFrames - before.totalVideoFrames;
          if (!video.paused && decoded > 12 && sample.droppedVideoFrames - before.droppedVideoFrames > decoded * .22) {
            stop();
            window.clearInterval(monitor);
          }
        }
        before = sample;
      }, 3000);
    }).catch(() => { if (!cancelled) stop(); });
    return () => {
      cancelled = true;
      window.clearInterval(monitor);
      renderer?.destroy();
    };
  }, [canvasRef, mediaKey, mode, videoRef]);
  return ready;
}
