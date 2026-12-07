import { useEffect, useRef } from 'react';
import { toast } from 'sonner';
import type { BitmapSubtitleSource } from '@/core/player/subtitle-service';
import { selectSubtitleTrack } from '../hooks/useAssSubtitle';
import type { ExternalSubtitle } from '../VideoPlayer.types';

export function selectedBitmapSubtitle(tracks: ExternalSubtitle[], selection: string): BitmapSubtitleSource | undefined {
  const track = selectSubtitleTrack(tracks, selection);
  if (!track) return;
  if (track.bitmap) return track.bitmap;
  const input = track.originalUrl || track.url;
  if (/\.sup(?:[?#]|$)/i.test(input)) return { url: input, format: 'pgs' };
  if (/\.idx(?:[?#]|$)/i.test(input)) {
    return { url: input.replace(/\.idx(?=[?#]|$)/i, '.sub'), indexUrl: input, format: 'vobsub' };
  }
  if (track.bitmapIndexUrl) return { url: input, indexUrl: track.bitmapIndexUrl, format: 'vobsub' };
}

async function readBitmap(url: string, limit: number, signal: AbortSignal) {
  const response = await fetch(url, { signal });
  if (!response.ok || !response.body) throw new Error('Could not read the bitmap subtitle.');
  const chunks = [];
  let length = 0;
  const reader = response.body.getReader();
  try {
    for (;;) {
      const { done, value } = await reader.read();
      if (done) break;
      length += value.byteLength;
      if (length > limit) throw new Error('Bitmap subtitle exceeds the size limit.');
      chunks.push(value);
    }
  } finally {
    await reader.cancel().catch(() => {});
  }
  return new Uint8Array(await new Blob(chunks).arrayBuffer());
}

export function BitmapSubtitleOverlay({ videoRef, source, mediaKey, offset }: {
  videoRef: React.RefObject<HTMLVideoElement | null>;
  source?: BitmapSubtitleSource;
  mediaKey?: string;
  offset: number;
}) {
  const canvas = useRef<HTMLCanvasElement>(null);
  const offsetRef = useRef(offset);
  offsetRef.current = offset;
  useEffect(() => {
    const video = videoRef.current;
    const surface = canvas.current;
    const context = surface?.getContext('2d');
    if (!video || !surface || !context || !source?.url) return;
    const controller = new AbortController();
    const signal = controller.signal;
    let frame = 0;
    let previous = -2;
    void Promise.all([
      import('@/core/player/bitmap-subtitles'),
      readBitmap(source.url, 64 * 1024 * 1024, signal),
      source.indexUrl ? readBitmap(source.indexUrl, 2 * 1024 * 1024, signal) : undefined,
    ]).then(([decoder, bytes, index]) => {
      const cues = source.format === 'matroska' ? decoder.decodeMatroskaBitmaps(bytes)
        : source.format === 'pgs' ? decoder.decodePgs(bytes) : decoder.decodeVobSub(bytes, new TextDecoder().decode(index));
      if (!cues.length) throw new Error('No readable bitmap subtitle cues were found.');
      const draw = () => {
        if (signal.aborted) return;
        const time = video.currentTime + offsetRef.current;
        let low = 0, high = cues.length;
        while (low < high) {
          const middle = (low + high) >> 1;
          if (cues[middle].start <= time) low = middle + 1; else high = middle;
        }
        const index = low - 1;
        const cue = cues[index];
        const selected = cue && time < cue.end ? index : -1;
        if (selected !== previous) {
          previous = selected;
          context.clearRect(0, 0, surface.width, surface.height);
          if (selected >= 0) {
            surface.width = cue.width;
            surface.height = cue.height;
            surface.style.aspectRatio = cue.width + '/' + cue.height;
            for (const layer of cue.layers) {
              const image = context.createImageData(layer.width, layer.height);
              image.data.set(layer.rgba());
              context.putImageData(image, layer.x, layer.y);
            }
          }
        }
        frame = requestAnimationFrame(draw);
      };
      draw();
    }).catch(error => {
      if (!signal.aborted) toast.error(error instanceof Error ? error.message : 'Bitmap subtitle failed to load.');
    });
    return () => {
      controller.abort();
      cancelAnimationFrame(frame);
      context.clearRect(0, 0, surface.width, surface.height);
    };
  }, [mediaKey, source?.url, source?.format, source?.indexUrl, videoRef]);
  return source ? <canvas ref={canvas} aria-hidden="true" data-bitmap-subtitles
    className="pointer-events-none absolute inset-0 z-20 h-full w-full object-contain" /> : null;
}
