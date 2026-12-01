type MediaElement = HTMLVideoElement | HTMLAudioElement;

export interface MediaPlayerEventsDocumentLike {
  fullscreenElement: Element | null;
  addEventListener: (type: 'fullscreenchange', callback: () => void) => void;
  removeEventListener: (type: 'fullscreenchange', callback: () => void) => void;
}

export interface MediaPlayerEventHandlers {
  onPlay?: () => void;
  onPause?: () => void;
  onEnded?: () => void;
  onTimeUpdate?: (time: number) => void;
  onVolumeChange?: (volume: number) => void;
  onMuted?: (muted: boolean) => void;
  onMediaError?: (error: MediaError | null) => void;
  onFullscreenChange?: (fullscreen: boolean) => void;
}

export interface BindMediaPlayerEventsParams extends MediaPlayerEventHandlers {
  mediaElement: MediaElement;
  documentRef: MediaPlayerEventsDocumentLike;
}

export function bindMediaPlayerEvents({
  mediaElement,
  onPlay,
  onPause,
  onEnded,
  onTimeUpdate,
  onVolumeChange,
  onMuted,
  onMediaError,
  onFullscreenChange,
  documentRef,
}: BindMediaPlayerEventsParams): () => void {
  const onTimeUpdateEvent = () => onTimeUpdate?.(mediaElement.currentTime);
  const onVolumeChangeEvent = () => {
    onVolumeChange?.(mediaElement.volume);
    onMuted?.(mediaElement.muted);
  };
  const onMediaErrorEvent = () => onMediaError?.(mediaElement.error);
  const onFullscreenChangeEvent = () => onFullscreenChange?.(!!documentRef.fullscreenElement);

  if (onPlay) mediaElement.addEventListener('play', onPlay);
  if (onPause) mediaElement.addEventListener('pause', onPause);
  if (onEnded) mediaElement.addEventListener('ended', onEnded);
  if (onTimeUpdate) mediaElement.addEventListener('timeupdate', onTimeUpdateEvent);
  if (onVolumeChange) mediaElement.addEventListener('volumechange', onVolumeChangeEvent);
  if (onMediaError) mediaElement.addEventListener('error', onMediaErrorEvent);
  if (onFullscreenChange) documentRef.addEventListener('fullscreenchange', onFullscreenChangeEvent);

  return () => {
    if (onPlay) mediaElement.removeEventListener('play', onPlay);
    if (onPause) mediaElement.removeEventListener('pause', onPause);
    if (onEnded) mediaElement.removeEventListener('ended', onEnded);
    if (onTimeUpdate) mediaElement.removeEventListener('timeupdate', onTimeUpdateEvent);
    if (onVolumeChange) mediaElement.removeEventListener('volumechange', onVolumeChangeEvent);
    if (onMediaError) mediaElement.removeEventListener('error', onMediaErrorEvent);
    if (onFullscreenChange) documentRef.removeEventListener('fullscreenchange', onFullscreenChangeEvent);
  };
}
