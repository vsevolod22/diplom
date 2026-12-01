import { describe, expect, jest, test } from '@jest/globals';

import {
  bindMediaPlayerEvents,
  type MediaPlayerEventsDocumentLike,
} from '@/shared/ui/MediaPlayer/model/modules/media-player-events';

type Listener = () => void;

function createListenerMap() {
  return new Map<string, Set<Listener>>();
}

function registerListener(listeners: Map<string, Set<Listener>>, eventName: string, callback: Listener) {
  const existing = listeners.get(eventName) ?? new Set<Listener>();
  existing.add(callback);
  listeners.set(eventName, existing);
}

function unregisterListener(listeners: Map<string, Set<Listener>>, eventName: string, callback: Listener) {
  listeners.get(eventName)?.delete(callback);
}

function emit(listeners: Map<string, Set<Listener>>, eventName: string) {
  listeners.get(eventName)?.forEach((callback) => callback());
}

function createMediaElementListeners() {
  const listeners = createListenerMap();

  const mediaElement = {
    currentTime: 0,
    volume: 1,
    muted: false,
    error: null,
    addEventListener: jest.fn((eventName: string, callback: Listener) => {
      registerListener(listeners, eventName, callback);
    }),
    removeEventListener: jest.fn((eventName: string, callback: Listener) => {
      unregisterListener(listeners, eventName, callback);
    }),
  } as unknown as HTMLVideoElement;

  return { mediaElement, listeners };
}

function createDocumentListeners() {
  const listeners = createListenerMap();

  const documentRef: MediaPlayerEventsDocumentLike = {
    fullscreenElement: null,
    addEventListener: (eventName, callback) => {
      registerListener(listeners, eventName, callback);
    },
    removeEventListener: (eventName, callback) => {
      unregisterListener(listeners, eventName, callback);
    },
  };

  return { documentRef, listeners };
}

describe('media-player-events helpers', () => {
  test('bindMediaPlayerEvents wires callbacks through stable listeners and removes them on cleanup', () => {
    const { mediaElement, listeners: mediaListeners } = createMediaElementListeners();
    const { documentRef, listeners: documentListeners } = createDocumentListeners();

    mediaElement.currentTime = 18;
    mediaElement.volume = 0.25;
    mediaElement.muted = true;
    mediaElement.error = { message: 'decode-error' } as MediaError;

    const onPlay = jest.fn();
    const onPause = jest.fn();
    const onEnded = jest.fn();
    const onTimeUpdate = jest.fn();
    const onVolumeChange = jest.fn();
    const onMuted = jest.fn();
    const onMediaError = jest.fn();
    const onFullscreenChange = jest.fn();

    const cleanup = bindMediaPlayerEvents({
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
    });

    emit(mediaListeners, 'play');
    emit(mediaListeners, 'pause');
    emit(mediaListeners, 'ended');
    emit(mediaListeners, 'timeupdate');
    emit(mediaListeners, 'volumechange');
    emit(mediaListeners, 'error');
    emit(documentListeners, 'fullscreenchange');

    expect(onPlay).toHaveBeenCalledTimes(1);
    expect(onPause).toHaveBeenCalledTimes(1);
    expect(onEnded).toHaveBeenCalledTimes(1);
    expect(onTimeUpdate).toHaveBeenCalledWith(18);
    expect(onVolumeChange).toHaveBeenCalledWith(0.25);
    expect(onMuted).toHaveBeenCalledWith(true);
    expect(onMediaError).toHaveBeenCalledWith(mediaElement.error);
    expect(onFullscreenChange).toHaveBeenCalledWith(false);

    documentRef.fullscreenElement = {} as Element;
    emit(documentListeners, 'fullscreenchange');
    expect(onFullscreenChange).toHaveBeenLastCalledWith(true);

    cleanup();

    expect(mediaListeners.get('play')?.size ?? 0).toBe(0);
    expect(mediaListeners.get('pause')?.size ?? 0).toBe(0);
    expect(mediaListeners.get('ended')?.size ?? 0).toBe(0);
    expect(mediaListeners.get('timeupdate')?.size ?? 0).toBe(0);
    expect(mediaListeners.get('volumechange')?.size ?? 0).toBe(0);
    expect(mediaListeners.get('error')?.size ?? 0).toBe(0);
    expect(documentListeners.get('fullscreenchange')?.size ?? 0).toBe(0);
  });

  test('bindMediaPlayerEvents keeps volume listener contract coupled to onVolumeChange', () => {
    const { mediaElement, listeners } = createMediaElementListeners();
    const { documentRef } = createDocumentListeners();
    const onMuted = jest.fn();

    const cleanup = bindMediaPlayerEvents({
      mediaElement,
      onMuted,
      documentRef,
    });

    expect(listeners.has('volumechange')).toBe(false);

    cleanup();
  });
});
