import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../../');
const mediaPlayerRoot = path.resolve(repoRoot, 'src/shared/ui/MediaPlayer');
const mediaPlayerBoundaryPath = path.resolve(mediaPlayerRoot, 'model/media-player-shared-boundary.ts');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

const collectSourceFiles = (dirPath: string): string[] => {
  return fs.readdirSync(dirPath, { withFileTypes: true }).flatMap((entry) => {
    const targetPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      return collectSourceFiles(targetPath);
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    return entry.isFile() && isSourceFile ? [targetPath] : [];
  });
};

describe('TASK-173 media-player stack integration contracts', () => {
  it('keeps meeting view playback wiring through MeetingContentSection and MeetingVideoPlayer', () => {
    const meetingPage = readSource('src/pages/dashboard/meeting/view/MeetingPage.tsx');
    const meetingReviewSection = readSource('src/pages/dashboard/meeting/view/modules/MeetingReviewSection.tsx');
    const meetingContentSection = readSource('src/pages/dashboard/meeting/view/modules/MeetingContentSection.tsx');
    const meetingVideoPlayer = readSource('src/pages/dashboard/meeting/view/ui/MeetingVideoPlayer.tsx');

    expect(meetingPage.source).toContain("from './modules/MeetingMainContent';");
    expect(meetingReviewSection.source).toContain("from './MeetingContentSection';");
    expect(meetingReviewSection.source).toContain('<MeetingContentSection meeting={meeting} recording={meeting.recording ?? recordingPlaceholder} />');

    expect(meetingContentSection.source).toContain("from '../ui/MeetingVideoPlayer';");
    expect(meetingContentSection.source).toContain('<MeetingVideoPlayer recording={recording} className="w-full" />');

    expect(meetingVideoPlayer.source).toContain("from '@/shared/ui/MediaPlayer/MediaPlayer';");
    expect(meetingVideoPlayer.source).toContain('<MediaPlayer');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerControls');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerSeek');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerVolume');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerSettings timings={chapters} />');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerFullscreen />');
  });

  it('keeps audio and video playback branches inside one shared MediaPlayer contract', () => {
    const meetingVideoPlayer = readSource('src/pages/dashboard/meeting/view/ui/MeetingVideoPlayer.tsx');

    expect(meetingVideoPlayer.source).toContain('const isAudio = useMemo(() => {');
    expect(meetingVideoPlayer.source).toContain('isAudio ? (');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerAudio className="sr-only" preload="metadata" crossOrigin="anonymous">');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerVideo preload="metadata" playsInline crossOrigin="anonymous" poster={poster}>');
    expect(meetingVideoPlayer.source).toContain('{chaptersTrackSrc && <track kind="chapters" src={chaptersTrackSrc} label="Chapters" default />}');
    expect(meetingVideoPlayer.source).toContain('{captions?.map((track) => (');
    expect(meetingVideoPlayer.source).toContain('<MediaPlayerError onRetry={onRetry} onReload={onReload} />');
    expect(meetingVideoPlayer.source).toContain('onFullscreenChange={setIsFullscreen}');
  });

  it('keeps MediaPlayer root runtime delegated to S2 keyboard/events modules', () => {
    const mediaPlayerRootSource = readSource('src/shared/ui/MediaPlayer/MediaPlayer.tsx');
    const keyboardModule = readSource('src/shared/ui/MediaPlayer/model/modules/media-player-keyboard.ts');
    const eventsModule = readSource('src/shared/ui/MediaPlayer/model/modules/media-player-events.ts');
    const modulesIndex = readSource('src/shared/ui/MediaPlayer/model/modules/index.ts');

    expect(mediaPlayerRootSource.source).toContain("from './model/modules/media-player-events'");
    expect(mediaPlayerRootSource.source).toContain("from './model/modules/media-player-keyboard'");
    expect(mediaPlayerRootSource.source).toContain('bindMediaPlayerEvents({');
    expect(mediaPlayerRootSource.source).toContain('handleMediaPlayerKeyboardShortcut({');
    expect(mediaPlayerRootSource.source).toContain('isMediaPlayerKeyboardTarget(document.activeElement, mediaElement)');
    expect(mediaPlayerRootSource.source).toContain('isVolumeIndicatorShortcutKey(event.key)');

    expect(keyboardModule.source).toContain('export function handleMediaPlayerKeyboardShortcut(');
    expect(keyboardModule.source).toContain('export function isMediaPlayerKeyboardTarget(');
    expect(eventsModule.source).toContain('export function bindMediaPlayerEvents(');
    expect(modulesIndex.source).toContain("export * from './media-player-events';");
    expect(modulesIndex.source).toContain("export * from './media-player-keyboard';");
  });

  it('keeps playback/settings/seek modules wired through local media-player boundary facade', () => {
    const mediaPlayerRootSource = readSource('src/shared/ui/MediaPlayer/MediaPlayer.tsx');
    const mediaElements = readSource('src/shared/ui/MediaPlayer/modules/media-elements.tsx');
    const playbackControls = readSource('src/shared/ui/MediaPlayer/modules/playback-controls.tsx');
    const settings = readSource('src/shared/ui/MediaPlayer/modules/settings.tsx');
    const seek = readSource('src/shared/ui/MediaPlayer/modules/seek.tsx');
    const overlays = readSource('src/shared/ui/MediaPlayer/modules/overlays.tsx');
    const portalTooltip = readSource('src/shared/ui/MediaPlayer/modules/portal-tooltip.tsx');

    expect(mediaPlayerRootSource.source).toContain("from './model/media-player-shared-boundary';");
    expect(mediaPlayerRootSource.source).toContain('resolveMediaPlayerClassName as cn');
    expect(mediaPlayerRootSource.source).toContain('useMediaPlayerComposedRefs as useComposedRefs');

    expect(mediaElements.source).toContain("from '../model/media-player-shared-boundary';");
    expect(playbackControls.source).toContain("from '../model/media-player-shared-boundary';");
    expect(settings.source).toContain("from '../model/media-player-shared-boundary';");
    expect(seek.source).toContain("from '../model/media-player-shared-boundary';");
    expect(overlays.source).toContain("from '../model/media-player-shared-boundary';");
    expect(portalTooltip.source).toContain("from '../model/media-player-shared-boundary';");

    expect(playbackControls.source).toContain('MediaPlayerButton as Button');
    expect(playbackControls.source).toContain('MediaPlayerDropdownMenu as DropdownMenu');
    expect(settings.source).toContain('MediaPlayerBadge as Badge');
    expect(settings.source).toContain('MediaPlayerDropdownMenu as DropdownMenu');
    expect(portalTooltip.source).toContain('MediaPlayerTooltip as Tooltip');
  });

  it('keeps deep shared imports isolated to media-player boundary only', () => {
    const forbiddenPatterns = [
      "from '@/shared/utils';",
      'from "@/shared/utils";',
      "from '@/shared/ui/Badge/Badge';",
      'from "@/shared/ui/Badge/Badge";',
      "from '@/shared/ui/Button/Button';",
      'from "@/shared/ui/Button/Button";',
      "from '@/shared/ui/DropdownMenu/DropdownMenu';",
      'from "@/shared/ui/DropdownMenu/DropdownMenu";',
      "from '@/shared/ui/Tooltip/Tooltip';",
      'from "@/shared/ui/Tooltip/Tooltip";',
    ];

    const violations = collectSourceFiles(mediaPlayerRoot)
      .filter((filePath) => filePath !== mediaPlayerBoundaryPath)
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenPatterns.some((pattern) => line.trim().includes(pattern)))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  it('keeps public MediaPlayer exports stable for consumers', () => {
    const mediaPlayer = readSource('src/shared/ui/MediaPlayer/MediaPlayer.tsx');

    expect(mediaPlayer.source).toContain("export { useStoreSelector as useMediaPlayerStore } from './model';");
    expect(mediaPlayer.source).toContain(
      "export { useMediaSelector as useMediaPlayer } from 'media-chrome/react/media-store';",
    );
    expect(mediaPlayer.source).toContain('export { MediaPlayerRoot as MediaPlayer, MediaPlayerRoot as Root };');
    expect(mediaPlayer.source).toContain("export type { MediaPlayerTiming } from './model';");
  });
});
