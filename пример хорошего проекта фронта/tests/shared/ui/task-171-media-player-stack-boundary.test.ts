import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const mediaPlayerRoot = path.resolve(repoRoot, 'src/shared/ui/MediaPlayer');

const mediaPlayerRootPath = path.resolve(mediaPlayerRoot, 'MediaPlayer.tsx');
const mediaPlayerPlaybackControlsPath = path.resolve(mediaPlayerRoot, 'modules/playback-controls.tsx');
const mediaPlayerSettingsPath = path.resolve(mediaPlayerRoot, 'modules/settings.tsx');
const mediaPlayerPortalTooltipPath = path.resolve(mediaPlayerRoot, 'modules/portal-tooltip.tsx');
const mediaPlayerBoundaryPath = path.resolve(
  mediaPlayerRoot,
  'model/media-player-shared-boundary.ts',
);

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

describe('TASK-171 media-player stack boundary contracts', () => {
  test('keeps deep shared imports behind local media-player boundary', () => {
    const allowedImportFiles = new Set([mediaPlayerBoundaryPath]);
    const files = collectSourceFiles(mediaPlayerRoot).filter((filePath) => !allowedImportFiles.has(filePath));

    const forbiddenLineMatchers = [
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
      "from '../../Badge/Badge';",
      'from "../../Badge/Badge";',
      "from '../../Button/Button';",
      'from "../../Button/Button";',
      "from '../../DropdownMenu/DropdownMenu';",
      'from "../../DropdownMenu/DropdownMenu";',
      "from '../../Tooltip/Tooltip';",
      'from "../../Tooltip/Tooltip";',
    ];

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenLineMatchers.some((pattern) => line.trim().includes(pattern)))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
    expect(files).toContain(mediaPlayerRootPath);
    expect(files).toContain(mediaPlayerPlaybackControlsPath);
    expect(files).toContain(mediaPlayerSettingsPath);
    expect(files).toContain(mediaPlayerPortalTooltipPath);
  });

  test('wires media-player modules through explicit local boundary facade', () => {
    const mediaPlayerRootSource = fs.readFileSync(mediaPlayerRootPath, 'utf8');
    const mediaPlayerPlaybackControlsSource = fs.readFileSync(mediaPlayerPlaybackControlsPath, 'utf8');
    const mediaPlayerSettingsSource = fs.readFileSync(mediaPlayerSettingsPath, 'utf8');
    const mediaPlayerPortalTooltipSource = fs.readFileSync(mediaPlayerPortalTooltipPath, 'utf8');
    const mediaPlayerBoundarySource = fs.readFileSync(mediaPlayerBoundaryPath, 'utf8');
    expect(mediaPlayerRootSource).toContain("from './model/media-player-shared-boundary';");
    expect(mediaPlayerRootSource).toContain('resolveMediaPlayerClassName as cn');
    expect(mediaPlayerRootSource).toContain('useMediaPlayerComposedRefs as useComposedRefs');

    expect(mediaPlayerPlaybackControlsSource).toContain(
      "from '../model/media-player-shared-boundary';",
    );
    expect(mediaPlayerPlaybackControlsSource).toContain('MediaPlayerButton as Button');
    expect(mediaPlayerPlaybackControlsSource).toContain('MediaPlayerDropdownMenu as DropdownMenu');
    expect(mediaPlayerPlaybackControlsSource).toContain('resolveMediaPlayerClassName as cn');

    expect(mediaPlayerSettingsSource).toContain("from '../model/media-player-shared-boundary';");
    expect(mediaPlayerSettingsSource).toContain('MediaPlayerBadge as Badge');
    expect(mediaPlayerSettingsSource).toContain('MediaPlayerButton as Button');
    expect(mediaPlayerSettingsSource).toContain('MediaPlayerDropdownMenu as DropdownMenu');

    expect(mediaPlayerPortalTooltipSource).toContain("from '../model/media-player-shared-boundary';");
    expect(mediaPlayerPortalTooltipSource).toContain('MediaPlayerTooltip as Tooltip');
    expect(mediaPlayerPortalTooltipSource).toContain('MediaPlayerTooltipContent as TooltipContent');

    expect(mediaPlayerBoundarySource).toContain("import { Badge } from '@/shared/ui/Badge/Badge';");
    expect(mediaPlayerBoundarySource).toContain("import { Button } from '@/shared/ui/Button/Button';");
    expect(mediaPlayerBoundarySource).toContain("from '@/shared/ui/DropdownMenu/DropdownMenu';");
    expect(mediaPlayerBoundarySource).toContain(
      "import { Tooltip, TooltipContent, TooltipTrigger } from '@/shared/ui/Tooltip/Tooltip';",
    );
    expect(mediaPlayerBoundarySource).toContain("import { cn, useComposedRefs } from '@/shared/utils';");
    expect(mediaPlayerBoundarySource).toContain('export const resolveMediaPlayerClassName = cn;');
    expect(mediaPlayerBoundarySource).toContain('export const useMediaPlayerComposedRefs = useComposedRefs;');
    expect(mediaPlayerBoundarySource).toContain('export const MediaPlayerDropdownMenu = DropdownMenu;');
    expect(mediaPlayerBoundarySource).toContain('export const MediaPlayerTooltipTrigger = TooltipTrigger;');
  });
});
