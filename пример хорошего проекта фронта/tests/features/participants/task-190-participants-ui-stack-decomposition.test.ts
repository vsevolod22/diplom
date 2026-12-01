import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../..');
const participantsRoot = path.resolve(repoRoot, 'src/features/participants');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

const resolveTsxFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const absolutePath = path.resolve(dirPath, entry.name);
    if (entry.isDirectory()) {
      files.push(...resolveTsxFiles(absolutePath));
      continue;
    }
    if (entry.isFile() && entry.name.endsWith('.tsx')) {
      files.push(path.relative(repoRoot, absolutePath).split(path.sep).join('/'));
    }
  }

  return files;
};

describe('TASK-190 participants ui stack decomposition contracts', () => {
  it('keeps participants UI audit hotspots below 200 LOC after decomposition', () => {
    const overSoftLimit = resolveTsxFiles(participantsRoot)
      .map((relativePath) => ({
        relativePath,
        loc: fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8').split('\n').length,
      }))
      .filter((entry) => entry.loc > 200);

    expect(overSoftLimit).toEqual([]);
  });

  it('extracts toolbar types and delegates suggestions rendering to local ui module', () => {
    const toolbar = readSource('src/features/participants/modules/ParticipantsToolbar.tsx');
    const toolbarTypes = readSource(
      'src/features/participants/modules/model/types/participants-toolbar.types.ts',
    );
    const toolbarSuggestions = readSource(
      'src/features/participants/modules/ui/ParticipantsToolbarSuggestions.tsx',
    );

    expect(toolbar.source).toContain("from './model/types/participants-toolbar.types';");
    expect(toolbar.source).toContain("from './ui/ParticipantsToolbarSuggestions';");
    expect(toolbar.source).toContain('filterParticipantsToolbarSuggestions({');
    expect(toolbar.source).toContain('resolveParticipantsToolbarCandidate({');
    expect(toolbar.source).toContain('buildPreparedParticipantsToolbarSuggestions({');
    expect(toolbar.source).toContain('<ParticipantsToolbarSuggestions');
    expect(toolbar.source).not.toContain('interface ParticipantsToolbarProps');
    expect(toolbar.source).not.toContain('type MaybePromise');

    expect(toolbarTypes.source).toContain('export type MaybePromise');
    expect(toolbarTypes.source).toContain('export interface ParticipantsToolbarProps');
    expect(toolbarSuggestions.source).toContain('export const ParticipantsToolbarSuggestions =');
    expect(toolbarSuggestions.source).toContain('onSuggestionSelect(raw.id);');
  });

  it('extracts participants manager and list props contracts into model/ui-types', () => {
    const participantsManager = readSource('src/features/participants/ParticipantsManager.tsx');
    const participantsList = readSource('src/features/participants/modules/ParticipantsList.tsx');
    const participantsUiTypes = readSource('src/features/participants/model/ui-types.ts');

    expect(participantsManager.source).toContain("from './model/ui-types';");
    expect(participantsManager.source).toContain("export type { ParticipantsManagerProps } from './model/ui-types';");
    expect(participantsManager.source).not.toContain('export interface ParticipantsManagerProps');

    expect(participantsList.source).toContain("from '../model/ui-types';");
    expect(participantsList.source).not.toContain('interface ParticipantsListProps');

    expect(participantsUiTypes.source).toContain('export interface ParticipantsManagerProps');
    expect(participantsUiTypes.source).toContain('export interface ParticipantsListProps');
    expect(participantsUiTypes.source).toContain('import type { MaybePromise } from');
  });
});
