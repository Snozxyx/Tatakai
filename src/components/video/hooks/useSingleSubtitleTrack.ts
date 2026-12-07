import { useEffect, type RefObject } from 'react';
import { useTranslation } from 'react-i18next';
import { applySubtitleTextTracks } from '@/core/player/subtitle-selection';

export function useSingleSubtitleTrack(videoRef: RefObject<HTMLVideoElement | null>, selection: string, sourceKey: string, trackKey?: unknown) {
  const { i18n } = useTranslation();
  const language = i18n.language || 'en';
  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const apply = () => applySubtitleTextTracks(video, selection, language);
    const mediaEvents = ['loadedmetadata', 'loadeddata', 'canplay', 'seeked', 'play'] as const;
    const trackEvents = ['addtrack', 'removetrack', 'change'] as const;
    apply();
    for (const event of mediaEvents) video.addEventListener(event, apply);
    for (const event of trackEvents) video.textTracks.addEventListener?.(event, apply);
    return () => {
      for (const event of mediaEvents) video.removeEventListener(event, apply);
      for (const event of trackEvents) video.textTracks.removeEventListener?.(event, apply);
    };
  }, [selection, sourceKey, trackKey, videoRef, language]);
}
