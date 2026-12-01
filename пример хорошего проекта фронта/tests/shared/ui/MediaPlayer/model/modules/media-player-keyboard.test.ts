import { describe, expect, jest, test } from '@jest/globals';
import { MediaActionTypes } from 'media-chrome/react/media-store';

import {
  handleMediaPlayerKeyboardShortcut,
  isMediaPlayerKeyboardTarget,
  isVolumeIndicatorShortcutKey,
  type MediaPlayerDocumentLike,
  resolvePlaybackRate,
} from '@/shared/ui/MediaPlayer/model/modules/media-player-keyboard';

type MediaElement = HTMLVideoElement | HTMLAudioElement;

function createMediaElement(overrides: Partial<MediaElement> = {}): MediaElement {
  const base = {
    paused: true,
    muted: false,
    duration: 0,
    currentTime: 0,
    volume: 1,
    playbackRate: 1,
    textTracks: { length: 0 } as TextTrackList,
    currentSrc: '',
    loop: false,
    querySelector: jest.fn(() => null),
  } as unknown as MediaElement;

  return Object.assign(base, overrides);
}

function createDocumentRef(overrides: Partial<MediaPlayerDocumentLike> = {}): MediaPlayerDocumentLike {
  return {
    fullscreenElement: null,
    pictureInPictureElement: null,
    body: {
      appendChild: (node: Node) => node,
      removeChild: (node: Node) => node,
    },
    createElement: () =>
      ({
        href: '',
        download: '',
        click: jest.fn(),
      }) as unknown as HTMLAnchorElement,
    ...overrides,
  };
}

describe('media-player-keyboard helpers', () => {
  test('resolvePlaybackRate changes speed within SPEEDS boundaries', () => {
    expect(resolvePlaybackRate(1, 'decrease')).toBe(0.75);
    expect(resolvePlaybackRate(1, 'increase')).toBe(1.25);
    expect(resolvePlaybackRate(0.5, 'decrease')).toBe(0.5);
    expect(resolvePlaybackRate(2, 'increase')).toBe(2);
    expect(resolvePlaybackRate(1.1, 'increase')).toBe(0.5);
  });

  test('isVolumeIndicatorShortcutKey recognizes only dedicated hotkeys', () => {
    expect(isVolumeIndicatorShortcutKey('ArrowUp')).toBe(true);
    expect(isVolumeIndicatorShortcutKey('arrowdown')).toBe(true);
    expect(isVolumeIndicatorShortcutKey('m')).toBe(true);
    expect(isVolumeIndicatorShortcutKey('k')).toBe(false);
  });

  test('isMediaPlayerKeyboardTarget allows only media element or focused descendants of player root', () => {
    const mediaElement = createMediaElement();
    const playerChild = {
      closest: jest.fn(() => ({ dataset: { slot: 'media-player' } })),
    } as unknown as Element;
    const foreignElement = {
      closest: jest.fn(() => null),
    } as unknown as Element;

    expect(
      isMediaPlayerKeyboardTarget(mediaElement as unknown as Element, mediaElement),
    ).toBe(true);
    expect(isMediaPlayerKeyboardTarget(playerChild, mediaElement)).toBe(true);
    expect(isMediaPlayerKeyboardTarget(foreignElement, mediaElement)).toBe(false);
    expect(isMediaPlayerKeyboardTarget(null, mediaElement)).toBe(false);
  });

  test('handleMediaPlayerKeyboardShortcut dispatches play toggle and seek shortcuts', () => {
    const mediaElement = createMediaElement({
      paused: true,
      duration: 45,
      currentTime: 12,
    });
    const dispatch = jest.fn();

    const playHandled = handleMediaPlayerKeyboardShortcut({
      key: 'k',
      shiftKey: false,
      mediaElement,
      isVideo: false,
      dispatch,
      onVolumeIndicatorTrigger: jest.fn(),
      documentRef: createDocumentRef(),
    });

    const seekHandled = handleMediaPlayerKeyboardShortcut({
      key: 'ArrowRight',
      shiftKey: false,
      mediaElement,
      isVideo: true,
      dispatch,
      onVolumeIndicatorTrigger: jest.fn(),
      documentRef: createDocumentRef(),
    });

    expect(playHandled).toBe(true);
    expect(seekHandled).toBe(true);
    expect(dispatch).toHaveBeenNthCalledWith(1, {
      type: MediaActionTypes.MEDIA_PLAY_REQUEST,
    });
    expect(dispatch).toHaveBeenNthCalledWith(2, {
      type: MediaActionTypes.MEDIA_SEEK_REQUEST,
      detail: 17,
    });
  });

  test('download shortcut creates and clicks anchor only when download control exists', () => {
    const mediaElement = createMediaElement({
      currentSrc: 'https://example.com/video.mp4',
      querySelector: jest.fn(() => ({}) as Element),
    });
    const mediaWithoutDownload = createMediaElement();
    const dispatch = jest.fn();
    const link = {
      href: '',
      download: '',
      click: jest.fn(),
    } as unknown as HTMLAnchorElement;
    const linkClick = jest.fn();
    const appendChild = jest.fn((node: Node) => node);
    const removeChild = jest.fn((node: Node) => node);
    const createElement = jest.fn(() => link);
    (link as { click: unknown }).click = linkClick;

    const handledWithoutDownload = handleMediaPlayerKeyboardShortcut({
      key: 'd',
      shiftKey: false,
      mediaElement: mediaWithoutDownload,
      isVideo: true,
      dispatch,
      onVolumeIndicatorTrigger: jest.fn(),
      documentRef: createDocumentRef({
        body: {
          appendChild,
          removeChild,
        },
        createElement,
      }),
    });

    const handledWithDownload = handleMediaPlayerKeyboardShortcut({
      key: 'd',
      shiftKey: false,
      mediaElement,
      isVideo: true,
      dispatch,
      onVolumeIndicatorTrigger: jest.fn(),
      documentRef: createDocumentRef({
        body: {
          appendChild,
          removeChild,
        },
        createElement,
      }),
    });

    expect(handledWithoutDownload).toBe(false);
    expect(handledWithDownload).toBe(true);
    expect(appendChild).toHaveBeenCalledWith(link);
    expect(linkClick).toHaveBeenCalledTimes(1);
    expect(removeChild).toHaveBeenCalledWith(link);
    expect(dispatch).not.toHaveBeenCalled();
  });
});
