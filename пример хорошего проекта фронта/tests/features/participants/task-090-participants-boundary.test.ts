import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../');
const participantsRoot = path.resolve(repoRoot, 'src/features/participants');

const collectParticipantsSourceFiles = (dir: string): string[] => {
  const entries = fs.readdirSync(dir, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dir, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectParticipantsSourceFiles(fullPath));
      continue;
    }

    if (entry.isFile() && (fullPath.endsWith('.ts') || fullPath.endsWith('.tsx'))) {
      files.push(fullPath);
    }
  }

  return files;
};

describe('TASK-090 participants boundary contracts', () => {
  it('participants feature has no direct deep imports from auth/projects internals', () => {
    const forbiddenPattern = /from ['"]@\/features\/(auth|projects)\/(model|modules|ui|lib)\//;
    const files = collectParticipantsSourceFiles(participantsRoot);

    const violations = files
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    expect(violations).toEqual([]);
  });

  it('participants module keeps local contracts for external member sources', () => {
    const typesSource = fs.readFileSync(
      path.resolve(participantsRoot, 'model/types.ts'),
      'utf8',
    );
    const hookSource = fs.readFileSync(
      path.resolve(participantsRoot, 'model/hooks/useParticipantsManager.ts'),
      'utf8',
    );
    const utilsSource = fs.readFileSync(
      path.resolve(participantsRoot, 'model/utils/participants.ts'),
      'utf8',
    );

    expect(typesSource).toContain('export interface ParticipantMember');
    expect(hookSource).toContain('projectMembers: ParticipantMember[]');
    expect(utilsSource).toContain('member: ParticipantMember | null | undefined');
  });
});
