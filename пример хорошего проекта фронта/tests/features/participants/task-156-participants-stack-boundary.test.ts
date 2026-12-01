import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const participantsRoot = path.resolve(repoRoot, 'src/features/participants');
const participantsUtilsPath = path.resolve(participantsRoot, 'model/utils/participants.ts');
const participantsStatePath = path.resolve(
  participantsRoot,
  'model/modules/participants-manager-state.ts',
);
const participantsManagerPath = path.resolve(participantsRoot, 'ParticipantsManager.tsx');
const participantsSharedBoundaryPath = path.resolve(participantsRoot, 'model/shared-boundary.ts');

const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    if (entry.isFile() && isSourceFile) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-156 participants stack boundary contracts', () => {
  it('keeps shared internals localized to the participants shared boundary', () => {
    const files = collectSourceFiles(participantsRoot).filter(
      (filePath) => filePath !== participantsSharedBoundaryPath,
    );

    const forbiddenLineMatchers = [
      "from '@/shared/config/i18n/i18n'",
      'from "@/shared/config/i18n/i18n"',
      "from '@/shared/utils/roles'",
      'from "@/shared/utils/roles"',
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
    expect(files).toContain(participantsUtilsPath);
    expect(files).toContain(participantsStatePath);
  });

  it('keeps state/utils wired through local participants shared boundary facade', () => {
    const boundarySource = fs.readFileSync(participantsSharedBoundaryPath, 'utf8');
    const utilsSource = fs.readFileSync(participantsUtilsPath, 'utf8');
    const stateSource = fs.readFileSync(participantsStatePath, 'utf8');
    const managerSource = fs.readFileSync(participantsManagerPath, 'utf8');

    expect(boundarySource).toContain("import i18n from '@/shared/config/i18n/i18n';");
    expect(boundarySource).toContain(
      "import { getUserRoleLabel, normalizeUserRoleKey } from '@/shared/utils/roles';",
    );

    expect(utilsSource).toContain("from '../shared-boundary';");
    expect(utilsSource).not.toContain("from '@/shared/config/i18n/i18n'");
    expect(utilsSource).not.toContain("from '@/shared/utils/roles'");

    expect(stateSource).toContain("from '../shared-boundary';");
    expect(stateSource).not.toContain("from '@/shared/utils/roles'");

    expect(managerSource).toContain("import { InfoAlert, Skeleton } from '@/shared/ui';");
    expect(managerSource).not.toContain("from '@/shared/ui/Skeleton/Skeleton'");
  });
});
