import { useEffect, useRef } from 'react';

type PlaybackMetadata = {
  title?: string;
  episode?: string;
  poster?: string;
  next?: () => void;
  previous?: () => void;
};

let activeOwner: symbol | null = null;

export function useMediaSession(videoRef: React.RefObject<HTMLVideoElement | null>, metadata: PlaybackMetadata, mediaKey?: string | number) {
  const latest = useRef(metadata);
  latest.current = metadata;
  useEffect(() => {
    const video = videoRef.current;
    const session = typeof navigator !== 'undefined' ? navigator.mediaSession : undefined;
    if (!video || !session || typeof session.setActionHandler !== 'function') return;
    const owner = Symbol();
    const set = (name: MediaSessionAction, action: MediaSessionActionHandler | null) => {
      try { session.setActionHandler(name, action); } catch { /* Platform action unavailable. */ }
    };
    const seek = (seconds: number) => {
      if (Number.isFinite(video.duration) && Number.isFinite(seconds)) video.currentTime = Math.max(0, Math.min(video.duration, seconds));
    };
    const position = () => {
      if (activeOwner !== owner || !(video.duration > 0 && Number.isFinite(video.duration))) return;
      try { session.setPositionState({ duration: video.duration, playbackRate: video.playbackRate,
        position: Math.min(video.duration, Math.max(0, video.currentTime)) }); } catch {}
    };
    const claim = () => {
      activeOwner = owner;
      const { title, episode, poster, next, previous } = latest.current;
      try {
        if (typeof MediaMetadata !== 'undefined') session.metadata = new MediaMetadata({
          title: episode && title ? title + ' · ' + episode : episode || title || 'Tatakai',
          artwork: poster ? [{ src: poster }] : [],
        });
      } catch {}
      session.playbackState = 'playing';
      set('play', () => { void video.play().catch(() => {}); });
      set('pause', () => video.pause());
      set('stop', () => video.pause());
      set('seekbackward', info => seek(video.currentTime - (info.seekOffset || 10)));
      set('seekforward', info => seek(video.currentTime + (info.seekOffset || 10)));
      set('seekto', info => { if (info.seekTime != null) seek(info.seekTime); });
      set('previoustrack', previous ? () => latest.current.previous?.() : null);
      set('nexttrack', next ? () => latest.current.next?.() : null);
      position();
    };
    const paused = () => { if (activeOwner === owner) { session.playbackState = 'paused'; position(); } };
    const events = ['timeupdate', 'durationchange', 'seeked', 'ratechange'];
    for (const event of events) video.addEventListener(event, position);
    video.addEventListener('play', claim);
    video.addEventListener('pause', paused);
    video.addEventListener('ended', paused);
    if (!video.paused) claim();
    return () => {
      for (const event of events) video.removeEventListener(event, position);
      video.removeEventListener('play', claim);
      video.removeEventListener('pause', paused);
      video.removeEventListener('ended', paused);
      if (activeOwner !== owner) return;
      activeOwner = null;
      session.metadata = null;
      session.playbackState = 'none';
      for (const name of ['play', 'pause', 'stop', 'seekbackward', 'seekforward', 'seekto', 'previoustrack', 'nexttrack'] as const) set(name, null);
      try { session.setPositionState(); } catch {}
    };
  }, [videoRef, mediaKey, metadata.title, metadata.episode, metadata.poster, Boolean(metadata.next), Boolean(metadata.previous)]);
}
