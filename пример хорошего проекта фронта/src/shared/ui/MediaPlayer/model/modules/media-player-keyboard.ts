import { MediaActionTypes } from 'media-chrome/react/media-store';

import { SEEK_STEP_LONG, SEEK_STEP_SHORT, SPEEDS } from '../constants';

type MediaElement = HTMLVideoElement | HTMLAudioElement;
type MediaPlayerActionType = (typeof MediaActionTypes)[keyof typeof MediaActionTypes];

export interface MediaPlayerDispatchAction {
  type: MediaPlayerActionType;
  detail?: number;
}

export type MediaPlayerDispatch = (action: MediaPlayerDispatchAction) => void;

export interface MediaPlayerDocumentLike {
  fullscreenElement: Element | null;
  pictureInPictureElement: Element | null;
  body: {
    appendChild: (node: Node) => Node;
    removeChild: (node: Node) => Node;
  };
  createElement: (tagName: 'a') => HTMLAnchorElement;
  exitPictureInPicture?: () => Promise<void>;
}

export interface MediaPlayerKeyboardShortcutParams {
  key: string;
  shiftKey: boolean;
  mediaElement: MediaElement;
  isVideo: boolean;
  dispatch: MediaPlayerDispatch;
  onVolumeIndicatorTrigger: () => void;
  onPipError?: (error: unknown, state: 'enter' | 'exit') => void;
  documentRef: MediaPlayerDocumentLike;
}

const DIGIT_SHORTCUT_PATTERN = /^[0-9]$/;

function isAudioElement(mediaElement: MediaElement): mediaElement is HTMLAudioElement {
  return typeof HTMLAudioElement !== 'undefined' && mediaElement instanceof HTMLAudioElement;
}

function createDownloadLink(mediaElement: MediaElement, documentRef: MediaPlayerDocumentLike) {
  if (!mediaElement.currentSrc) return;

  const link = documentRef.createElement('a');
  link.href = mediaElement.currentSrc;
  link.download = '';
  documentRef.body.appendChild(link);
  link.click();
  documentRef.body.removeChild(link);
}

function togglePictureInPicture({
  mediaElement,
  dispatch,
  onPipError,
  documentRef,
}: Pick<MediaPlayerKeyboardShortcutParams, 'mediaElement' | 'dispatch' | 'onPipError' | 'documentRef'>) {
  const requestPictureInPicture = (
    mediaElement as HTMLVideoElement & { requestPictureInPicture?: () => Promise<unknown> }
  ).requestPictureInPicture;

  if (typeof requestPictureInPicture !== 'function') return;

  const isPip = documentRef.pictureInPictureElement === mediaElement;
  dispatch({
    type: isPip ? MediaActionTypes.MEDIA_EXIT_PIP_REQUEST : MediaActionTypes.MEDIA_ENTER_PIP_REQUEST,
  });

  if (isPip) {
    documentRef.exitPictureInPicture?.().catch((error) => {
      onPipError?.(error, 'exit');
    });
    return;
  }

  requestPictureInPicture.call(mediaElement).catch((error) => {
    onPipError?.(error, 'enter');
  });
}

export function resolvePlaybackRate(
  currentRate: number,
  direction: 'decrease' | 'increase',
): number {
  const currentIndex = SPEEDS.indexOf(currentRate);

  if (direction === 'decrease') {
    const nextIndex = Math.max(0, currentIndex - 1);
    return SPEEDS[nextIndex] ?? 1;
  }

  const nextIndex = Math.min(SPEEDS.length - 1, currentIndex + 1);
  return SPEEDS[nextIndex] ?? 1;
}

export function isVolumeIndicatorShortcutKey(key: string): boolean {
  const normalizedKey = key.toLowerCase();
  return normalizedKey === 'arrowup' || normalizedKey === 'arrowdown' || normalizedKey === 'm';
}

export function isMediaPlayerKeyboardTarget(
  activeElement: Element | null,
  mediaElement: MediaElement,
): boolean {
  if (!activeElement) return false;
  return activeElement === mediaElement || activeElement.closest('[data-slot="media-player"]') !== null;
}

export function handleMediaPlayerKeyboardShortcut({
  key,
  shiftKey,
  mediaElement,
  isVideo,
  dispatch,
  onVolumeIndicatorTrigger,
  onPipError,
  documentRef,
}: MediaPlayerKeyboardShortcutParams): boolean {
  const normalizedKey = key.toLowerCase();

  switch (normalizedKey) {
    case ' ':
    case 'k':
      dispatch({
        type: mediaElement.paused ? MediaActionTypes.MEDIA_PLAY_REQUEST : MediaActionTypes.MEDIA_PAUSE_REQUEST,
      });
      return true;

    case 'f':
      dispatch({
        type: documentRef.fullscreenElement
          ? MediaActionTypes.MEDIA_EXIT_FULLSCREEN_REQUEST
          : MediaActionTypes.MEDIA_ENTER_FULLSCREEN_REQUEST,
      });
      return true;

    case 'm':
      if (isVideo) {
        onVolumeIndicatorTrigger();
      }
      dispatch({
        type: mediaElement.muted ? MediaActionTypes.MEDIA_UNMUTE_REQUEST : MediaActionTypes.MEDIA_MUTE_REQUEST,
      });
      return true;

    case 'arrowright':
      if (isVideo || (isAudioElement(mediaElement) && shiftKey)) {
        dispatch({
          type: MediaActionTypes.MEDIA_SEEK_REQUEST,
          detail: Math.min(mediaElement.duration, mediaElement.currentTime + SEEK_STEP_SHORT),
        });
      }
      return true;

    case 'arrowleft':
      if (isVideo || (isAudioElement(mediaElement) && shiftKey)) {
        dispatch({
          type: MediaActionTypes.MEDIA_SEEK_REQUEST,
          detail: Math.max(0, mediaElement.currentTime - SEEK_STEP_SHORT),
        });
      }
      return true;

    case 'arrowup':
      if (isVideo) {
        onVolumeIndicatorTrigger();
        dispatch({
          type: MediaActionTypes.MEDIA_VOLUME_REQUEST,
          detail: Math.min(1, mediaElement.volume + 0.1),
        });
      }
      return true;

    case 'arrowdown':
      if (isVideo) {
        onVolumeIndicatorTrigger();
        dispatch({
          type: MediaActionTypes.MEDIA_VOLUME_REQUEST,
          detail: Math.max(0, mediaElement.volume - 0.1),
        });
      }
      return true;

    case '<':
      dispatch({
        type: MediaActionTypes.MEDIA_PLAYBACK_RATE_REQUEST,
        detail: resolvePlaybackRate(mediaElement.playbackRate, 'decrease'),
      });
      return true;

    case '>':
      dispatch({
        type: MediaActionTypes.MEDIA_PLAYBACK_RATE_REQUEST,
        detail: resolvePlaybackRate(mediaElement.playbackRate, 'increase'),
      });
      return true;

    case 'c':
      if (isVideo && mediaElement.textTracks.length > 0) {
        dispatch({
          type: MediaActionTypes.MEDIA_TOGGLE_SUBTITLES_REQUEST,
        });
      }
      return true;

    case 'd': {
      const hasDownload = mediaElement.querySelector('[data-slot="media-player-download"]');
      if (!hasDownload) return false;

      createDownloadLink(mediaElement, documentRef);
      return true;
    }

    case 'p':
      if (isVideo) {
        togglePictureInPicture({
          mediaElement,
          dispatch,
          onPipError,
          documentRef,
        });
      }
      return true;

    case 'r':
      mediaElement.loop = !mediaElement.loop;
      return true;

    case 'j':
      dispatch({
        type: MediaActionTypes.MEDIA_SEEK_REQUEST,
        detail: Math.max(0, mediaElement.currentTime - SEEK_STEP_LONG),
      });
      return true;

    case 'l':
      dispatch({
        type: MediaActionTypes.MEDIA_SEEK_REQUEST,
        detail: Math.min(mediaElement.duration, mediaElement.currentTime + SEEK_STEP_LONG),
      });
      return true;

    case 'home':
      dispatch({
        type: MediaActionTypes.MEDIA_SEEK_REQUEST,
        detail: 0,
      });
      return true;

    case 'end':
      dispatch({
        type: MediaActionTypes.MEDIA_SEEK_REQUEST,
        detail: mediaElement.duration,
      });
      return true;

    default:
      if (DIGIT_SHORTCUT_PATTERN.test(normalizedKey)) {
        const percent = Number.parseInt(normalizedKey, 10) / 10;
        dispatch({
          type: MediaActionTypes.MEDIA_SEEK_REQUEST,
          detail: mediaElement.duration * percent,
        });
        return true;
      }

      return false;
  }
}
