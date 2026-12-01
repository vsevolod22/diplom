import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const shareRoot = path.resolve(repoRoot, 'src/features/share');
const shareDialogPath = path.resolve(shareRoot, 'ShareMeetingDialog.tsx');
const shareBoundaryPath = path.resolve(shareRoot, 'model/share-boundary.ts');
const shareDownloadHookPath = path.resolve(shareRoot, 'model/api/use-download-meeting-share.ts');
const shareSendEmailHookPath = path.resolve(shareRoot, 'model/api/use-send-meeting-share-email.ts');
const shareApiAdapterPath = path.resolve(shareRoot, 'model/adapters/share-api.shared-adapter.ts');
const shareApiPortPath = path.resolve(shareRoot, 'model/ports/share-api.port.ts');

const collectSourceFiles = (dirPath: string): string[] => {
  return fs.readdirSync(dirPath, { withFileTypes: true }).flatMap((entry) => {
    const targetPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      return collectSourceFiles(targetPath);
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    return isSourceFile ? [targetPath] : [];
  });
};

describe('TASK-159 share stack boundary contracts', () => {
  test('keeps shared API/config deep imports behind dedicated share adapter', () => {
    const allowedSharedImportFiles = new Set([shareApiAdapterPath]);
    const files = collectSourceFiles(shareRoot).filter(
      (filePath) => !allowedSharedImportFiles.has(filePath),
    );

    const forbiddenLineMatchers = [
      "from '@/shared/api/request-client'",
      'from "@/shared/api/request-client"',
      "from '@/shared/config/api/config'",
      'from "@/shared/config/api/config"',
      "from '@/shared/api/request-client'",
      'from "@/shared/api/request-client"',
      "from '@/shared/api/schema-compat'",
      'from "@/shared/api/schema-compat"',
    ];

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) =>
            forbiddenLineMatchers.some((pattern) => line.trim().includes(pattern)),
          )
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
    expect(files).toContain(shareDownloadHookPath);
    expect(files).toContain(shareSendEmailHookPath);
  });

  test('wires share hooks through local boundary facade and stable shared hooks entrypoint', () => {
    const downloadHookSource = fs.readFileSync(shareDownloadHookPath, 'utf8');
    const sendHookSource = fs.readFileSync(shareSendEmailHookPath, 'utf8');
    const boundarySource = fs.readFileSync(shareBoundaryPath, 'utf8');
    const dialogSource = fs.readFileSync(shareDialogPath, 'utf8');
    const portSource = fs.readFileSync(shareApiPortPath, 'utf8');

    expect(downloadHookSource).toContain("from '../share-boundary';");
    expect(sendHookSource).toContain("from '../share-boundary';");
    expect(downloadHookSource).not.toContain("from '@/shared/api/request-client'");
    expect(sendHookSource).not.toContain("from '@/shared/api/request-client'");
    expect(sendHookSource).not.toContain("from '@/shared/api/schema-compat'");

    expect(boundarySource).toContain(
      "from './adapters/share-api.shared-adapter';",
    );
    expect(boundarySource).toContain('export const requestShareMeetingEmail');
    expect(boundarySource).toContain('export const readShareMeetingAccessToken');
    expect(boundarySource).toContain('export const readShareApiBaseUrl');

    expect(dialogSource).toContain("import { useIsMobile } from '@/shared/hooks';");
    expect(dialogSource).not.toContain("from '@/shared/hooks/useMobile/useMobile'");

    expect(portSource).toContain('export interface ShareMeetingEmailRequestBody');
    expect(portSource).toContain('export type SendShareMeetingEmailPort');
    expect(portSource).toContain('export type GetShareMeetingAccessTokenPort');
    expect(portSource).toContain('export type GetShareApiBaseUrlPort');
  });
});
