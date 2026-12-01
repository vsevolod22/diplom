import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../..');
const participantsRoot = path.resolve(repoRoot, 'src/features/participants');

const managerHookPath = path.resolve(
  participantsRoot,
  'model/hooks/useParticipantsManager.ts',
);
const toolbarPath = path.resolve(participantsRoot, 'modules/ParticipantsToolbar.tsx');
const participantColumnsPath = path.resolve(participantsRoot, 'modules/participantColumns.tsx');
const managerTransitionsPath = path.resolve(
  participantsRoot,
  'model/modules/participants-manager-transitions.ts',
);
const toolbarStatePath = path.resolve(
  participantsRoot,
  'model/modules/participants-toolbar-state.ts',
);
const displayModulePath = path.resolve(participantsRoot, 'model/modules/participants-display.ts');

describe('TASK-157 participants stack internal decomposition contracts', () => {
  it('extracts reusable participants helpers to model/modules', () => {
    expect(fs.existsSync(managerTransitionsPath)).toBe(true);
    expect(fs.existsSync(toolbarStatePath)).toBe(true);
    expect(fs.existsSync(displayModulePath)).toBe(true);

    const transitionsSource = fs.readFileSync(managerTransitionsPath, 'utf8');
    const toolbarStateSource = fs.readFileSync(toolbarStatePath, 'utf8');
    const displaySource = fs.readFileSync(displayModulePath, 'utf8');

    expect(transitionsSource).toContain('export const resolveParticipantsProjectSync');
    expect(transitionsSource).toContain('export const addParticipantToList');
    expect(transitionsSource).toContain('export const removeParticipantFromList');
    expect(transitionsSource).toContain('export const buildParticipantIdSet');

    expect(toolbarStateSource).toContain('export const filterParticipantsToolbarSuggestions');
    expect(toolbarStateSource).toContain('export const resolveParticipantsToolbarCandidate');
    expect(toolbarStateSource).toContain('export const buildPreparedParticipantsToolbarSuggestions');
    expect(toolbarStateSource).toContain('export const shouldShowParticipantsToolbarEmptyState');

    expect(displaySource).toContain('export const buildParticipantDisplayMeta');
    expect(displaySource).toContain('export const resolveParticipantDisplayName');
    expect(displaySource).toContain('export const resolveParticipantInitials');
  });

  it('delegates manager hook, toolbar and columns to extracted modules', () => {
    const managerHookSource = fs.readFileSync(managerHookPath, 'utf8');
    const toolbarSource = fs.readFileSync(toolbarPath, 'utf8');
    const columnsSource = fs.readFileSync(participantColumnsPath, 'utf8');

    expect(managerHookSource).toContain(
      "from '../modules/participants-manager-transitions';",
    );
    expect(managerHookSource).toContain('resolveParticipantsProjectSync({');
    expect(managerHookSource).toContain('buildParticipantIdSet(participants)');
    expect(managerHookSource).toContain('addParticipantToList({');
    expect(managerHookSource).toContain('removeParticipantFromList({');
    expect(managerHookSource).not.toContain('new Set(participants.map((participant) => participant.id))');
    expect(managerHookSource).not.toContain(
      'const nextParticipants = buildParticipantsFromMembers(projectMembers, {',
    );
    expect(managerHookSource).not.toContain(
      'const next = prev.filter((participant) => participant.id !== id);',
    );

    expect(toolbarSource).toContain("from '../model/modules/participants-toolbar-state';");
    expect(toolbarSource).toContain('filterParticipantsToolbarSuggestions({');
    expect(toolbarSource).toContain('resolveParticipantsToolbarCandidate({');
    expect(toolbarSource).toContain('buildPreparedParticipantsToolbarSuggestions({');
    expect(toolbarSource).toContain('shouldShowParticipantsToolbarEmptyState({');
    expect(toolbarSource).not.toContain('buildExcludedParticipantIds(');
    expect(toolbarSource).not.toContain('filteredSuggestions.find((item) => item.id === nextValue)');

    expect(columnsSource).toContain("from '../model/modules/participants-display';");
    expect(columnsSource).toContain('buildParticipantDisplayMeta({');
    expect(columnsSource).not.toContain('getInitials(');
  });
});
