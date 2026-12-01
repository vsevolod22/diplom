import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const mediaPlayerRoot = path.resolve(repoRoot, 'src/shared/ui/MediaPlayer');

const mediaPlayerRootPath = path.resolve(mediaPlayerRoot, 'MediaPlayer.tsx');
const mediaPlayerKeyboardModulePath = path.resolve(
  mediaPlayerRoot,
  'model/modules/media-player-keyboard.ts',
);
const mediaPlayerEventsModulePath = path.resolve(mediaPlayerRoot, 'model/modules/media-player-events.ts');
const mediaPlayerModulesIndexPath = path.resolve(mediaPlayerRoot, 'model/modules/index.ts');

describe('TASK-172 media-player stack internal decomposition', () => {
  test('MediaPlayer root delegates keyboard and media-event logic into model/modules', () => {
    const source = fs.readFileSync(mediaPlayerRootPath, 'utf8');

    expect(source).toContain("from './model/modules/media-player-events'");
    expect(source).toContain("from './model/modules/media-player-keyboard'");
    expect(source).toContain('bindMediaPlayerEvents');
    expect(source).toContain('handleMediaPlayerKeyboardShortcut');
    expect(source).toContain('isMediaPlayerKeyboardTarget');
    expect(source).toContain('isVolumeIndicatorShortcutKey');

    expect(source).not.toContain('switch (event.key.toLowerCase())');
    expect(source).not.toContain("mediaElement.addEventListener('timeupdate', () =>");
    expect(source).not.toContain("mediaElement.removeEventListener('timeupdate', () =>");
  });

  test('model/modules expose stable reusable helpers for keyboard + event wiring', () => {
    const keyboardModuleSource = fs.readFileSync(mediaPlayerKeyboardModulePath, 'utf8');
    const eventsModuleSource = fs.readFileSync(mediaPlayerEventsModulePath, 'utf8');
    const modulesIndexSource = fs.readFileSync(mediaPlayerModulesIndexPath, 'utf8');

    expect(keyboardModuleSource).toContain('export function handleMediaPlayerKeyboardShortcut(');
    expect(keyboardModuleSource).toContain('export function isMediaPlayerKeyboardTarget(');
    expect(keyboardModuleSource).toContain('export function isVolumeIndicatorShortcutKey(');
    expect(keyboardModuleSource).toContain('export function resolvePlaybackRate(');

    expect(eventsModuleSource).toContain('export function bindMediaPlayerEvents(');
    expect(eventsModuleSource).toContain('const onTimeUpdateEvent = () => onTimeUpdate?.(mediaElement.currentTime);');
    expect(eventsModuleSource).toContain('const onFullscreenChangeEvent = () => onFullscreenChange?.(!!documentRef.fullscreenElement);');

    expect(modulesIndexSource).toContain("export * from './media-player-events';");
    expect(modulesIndexSource).toContain("export * from './media-player-keyboard';");
  });
});
