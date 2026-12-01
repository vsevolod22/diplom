import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const managerHookPath = path.resolve(
  repoRoot,
  'src/features/participants/model/hooks/useParticipantsManager.ts',
);
const toolbarPath = path.resolve(repoRoot, 'src/features/participants/modules/ParticipantsToolbar.tsx');
const suggestionsModulePath = path.resolve(
  repoRoot,
  'src/features/participants/model/modules/participant-suggestions.ts',
);
const stateModulePath = path.resolve(
  repoRoot,
  'src/features/participants/model/modules/participants-manager-state.ts',
);
const transitionsModulePath = path.resolve(
  repoRoot,
  'src/features/participants/model/modules/participants-manager-transitions.ts',
);
const toolbarStateModulePath = path.resolve(
  repoRoot,
  'src/features/participants/model/modules/participants-toolbar-state.ts',
);

describe('TASK-091 participants internal decomposition contracts', () => {
  it('useParticipantsManager delegates reusable state logic to model/modules helpers', () => {
    const source = fs.readFileSync(managerHookPath, 'utf8');

    expect(source).toContain("from '../modules/participant-suggestions';");
    expect(source).toContain("from '../modules/participants-manager-state';");
    expect(source).toContain("from '../modules/participants-manager-transitions';");
    expect(source).toContain('mergeParticipantSuggestions');
    expect(source).toContain('filterParticipantSuggestions');
    expect(source).toContain('buildProjectMemberById');
    expect(source).toContain('addParticipantToList');
    expect(source).toContain('removeParticipantFromList');
    expect(source).toContain('resolveParticipantsProjectSync');

    expect(source).not.toContain("const map = new Map<string, ParticipantSuggestion>();");
    expect(source).not.toContain("const haystack = `${item.name ?? ''} ${item.email ?? ''}`.toLowerCase();");
    expect(source).not.toContain('const projectMember = projectMemberById.get(candidate.id);');
  });

  it('ParticipantsToolbar reuses centralized suggestion filter helper', () => {
    const source = fs.readFileSync(toolbarPath, 'utf8');

    expect(source).toContain("from '../model/modules/participants-toolbar-state';");
    expect(source).toContain('filterParticipantsToolbarSuggestions');
    expect(source).not.toContain('const fields = [candidate.name, candidate.email].filter');
  });

  it('participants model/modules expose suggestion and state helper contracts', () => {
    const suggestionsSource = fs.readFileSync(suggestionsModulePath, 'utf8');
    const stateSource = fs.readFileSync(stateModulePath, 'utf8');
    const transitionsSource = fs.readFileSync(transitionsModulePath, 'utf8');
    const toolbarStateSource = fs.readFileSync(toolbarStateModulePath, 'utf8');

    expect(suggestionsSource).toContain('export const mergeParticipantSuggestions');
    expect(suggestionsSource).toContain('export const filterParticipantSuggestions');
    expect(stateSource).toContain('export const buildProjectMemberById');
    expect(stateSource).toContain('export const buildParticipantFromSuggestion');
    expect(stateSource).toContain('export const PARTICIPANTS_MANAGER_COLUMNS_CONFIG');
    expect(transitionsSource).toContain('export const addParticipantToList');
    expect(transitionsSource).toContain('export const removeParticipantFromList');
    expect(transitionsSource).toContain('export const resolveParticipantsProjectSync');
    expect(toolbarStateSource).toContain('export const filterParticipantsToolbarSuggestions');
    expect(toolbarStateSource).toContain('export const buildPreparedParticipantsToolbarSuggestions');
  });
});
