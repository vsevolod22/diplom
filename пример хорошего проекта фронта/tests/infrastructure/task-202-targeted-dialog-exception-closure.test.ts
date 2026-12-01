import fs from 'node:fs';
import path from 'node:path';

type TaskItem = {
  id: string;
  status: string;
  dependencies: string[];
};

type RegistryEntry = {
  filePath: string;
  featureDomain: string;
  loc: number;
  hasInlineTypesOrProps: string;
  decompositionCandidate: string;
  candidateReason: string;
};

type MatrixEntry = {
  filePath: string;
  currentLoc: number;
  freezeViolationCodes: string;
  coverageStatus: string;
};

const repoRoot = path.resolve(__dirname, '../..');
const tasksPath = path.resolve(repoRoot, 'docs/tasks/tasks.json');
const freezeListPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-ui-quality-freeze-list.tsv');
const registryPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-registry.tsv');
const matrixPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-feature-ui-coverage-matrix.tsv');

const TARGETED_DIALOGS = [
  {
    filePath: 'src/features/meetings/members/MeetingDialogs/MeetingParticipantsDialog.tsx',
    expectedHasInlineTypesOrProps: 'no',
    expectedDecompositionCandidate: 'no',
    expectedCandidateReason: '-',
  },
  {
    filePath: 'src/features/company/modules/MemberAddDialog/CompanyMemberAddDialog.tsx',
    expectedHasInlineTypesOrProps: 'no',
    expectedDecompositionCandidate: 'no',
    expectedCandidateReason: '-',
  },
  {
    filePath: 'src/features/company/ui/CompanyMemberFormFields.tsx',
    expectedHasInlineTypesOrProps: 'yes',
    expectedDecompositionCandidate: 'yes',
    expectedCandidateReason: 'inline-types-props',
  },
] as const;

const parseTsvLines = (raw: string): string[] =>
  raw
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

const parseRegistry = (raw: string): RegistryEntry[] => {
  const lines = parseTsvLines(raw);

  expect(lines[0]).toBe('path\tfeature_domain\tloc\thas_inline_types_or_props\tdecomposition_candidate\tcandidate_reason');

  return lines.slice(1).map((line) => {
    const [filePath, featureDomain, locRaw, hasInlineTypesOrProps, decompositionCandidate, candidateReason] = line.split('\t');

    return {
      filePath,
      featureDomain,
      loc: Number(locRaw),
      hasInlineTypesOrProps,
      decompositionCandidate,
      candidateReason,
    };
  });
};

const parseMatrix = (raw: string): MatrixEntry[] => {
  const lines = parseTsvLines(raw);

  expect(lines[0]).toBe(
    'path\tfeature_domain\tbaseline_loc\tbaseline_has_inline_types_or_props\tbaseline_decomposition_candidate\tbaseline_candidate_reason\tcurrent_loc\tcurrent_has_inline_types_or_props\tcurrent_decomposition_candidate\tcurrent_candidate_reason\tfreeze_violation_codes\tcoverage_status\tstatus_rationale',
  );

  return lines.slice(1).map((line) => {
    const columns = line.split('\t');
    const filePath = columns[0];
    const currentLoc = Number(columns[6]);
    const freezeViolationCodes = columns[10];
    const coverageStatus = columns[11];

    return {
      filePath,
      currentLoc,
      freezeViolationCodes,
      coverageStatus,
    };
  });
};

describe('TASK-202 targeted dialog exception closure', () => {
  const tasksJson = JSON.parse(fs.readFileSync(tasksPath, 'utf8')) as { tasks: TaskItem[] };
  const taskMap = new Map(tasksJson.tasks.map((task) => [task.id, task]));
  const freezeListLines = parseTsvLines(fs.readFileSync(freezeListPath, 'utf8'));
  const freezeListBody = freezeListLines.slice(1).join('\n');
  const registryEntries = parseRegistry(fs.readFileSync(registryPath, 'utf8'));
  const matrixEntries = parseMatrix(fs.readFileSync(matrixPath, 'utf8'));
  const registryByPath = new Map(registryEntries.map((entry) => [entry.filePath, entry]));
  const matrixByPath = new Map(matrixEntries.map((entry) => [entry.filePath, entry]));

  test('keeps dependency gate valid for TASK-202', () => {
    const task202 = taskMap.get('TASK-202');

    expect(task202).toBeDefined();
    expect(task202?.dependencies).toEqual(['TASK-201']);
    expect(taskMap.get('TASK-201')?.status).toBe('done');
    expect(task202?.status === 'pending' || task202?.status === 'done').toBe(true);
  });

  test('removes targeted dialogs from freeze-list and marks them refactored in registry/matrix', () => {
    TARGETED_DIALOGS.forEach(
      ({
        filePath,
        expectedHasInlineTypesOrProps,
        expectedDecompositionCandidate,
        expectedCandidateReason,
      }) => {
        expect(freezeListBody).not.toContain(filePath);

        const registryEntry = registryByPath.get(filePath);
        expect(registryEntry).toBeDefined();
        expect(registryEntry?.hasInlineTypesOrProps).toBe(expectedHasInlineTypesOrProps);
        expect(registryEntry?.decompositionCandidate).toBe(expectedDecompositionCandidate);
        expect(registryEntry?.candidateReason).toBe(expectedCandidateReason);

        const matrixEntry = matrixByPath.get(filePath);
        expect(matrixEntry).toBeDefined();
        expect(matrixEntry?.freezeViolationCodes).toBe('-');
        expect(matrixEntry?.coverageStatus).toBe('refactored');
      },
    );

    expect(registryByPath.get('src/features/meetings/members/MeetingDialogs/MeetingParticipantsDialog.tsx')?.loc).toBeLessThanOrEqual(200);
    expect(matrixByPath.get('src/features/meetings/members/MeetingDialogs/MeetingParticipantsDialog.tsx')?.currentLoc).toBeLessThanOrEqual(
      200,
    );
  });
});
