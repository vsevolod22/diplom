import fs from 'node:fs';
import path from 'node:path';

type TaskItem = {
  id: string;
  status: string;
  dependencies: string[];
};

type FeatureStackEntry = {
  stack: string;
  waveTaskIds: string[];
  contractTestArtifacts: string[];
  checklistArtifacts: string[];
  regressionScenarioIds: string[];
  regressionCoverageNote: string;
};

const repoRoot = path.resolve(__dirname, '../..');
const tasksPath = path.resolve(repoRoot, 'docs/tasks/tasks.json');
const regressionChecklistPath = path.resolve(repoRoot, 'docs/ui/regression-checklist.md');
const task197ReportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-integration-stabilization.md');

const REQUIRED_TASK_005_SCENARIOS = [
  'AUTH-01',
  'AUTH-02',
  'MEET-01',
  'MEET-02',
  'MEET-03',
  'PROJ-01',
  'PROJ-02',
  'COMP-01',
  'AI-01',
  'AI-02',
];

const WAVE_E_STACK_MATRIX: FeatureStackEntry[] = [
  {
    stack: 'auth',
    waveTaskIds: ['TASK-188'],
    contractTestArtifacts: ['tests/features/auth/task-152-auth-component-integration-contract.test.ts'],
    checklistArtifacts: ['docs/auth/auth-component-integration-checklist.md'],
    regressionScenarioIds: ['AUTH-01', 'AUTH-02'],
    regressionCoverageNote: 'direct',
  },
  {
    stack: 'dashboard',
    waveTaskIds: ['TASK-188'],
    contractTestArtifacts: ['tests/features/dashboard/task-104-dashboard-integration-contract.test.ts'],
    checklistArtifacts: ['docs/dashboard/dashboard-integration-checklist.md'],
    regressionScenarioIds: [],
    regressionCoverageNote: 'indirect via dashboard routes and feature checklists',
  },
  {
    stack: 'projects',
    waveTaskIds: ['TASK-189'],
    contractTestArtifacts: ['tests/features/projects/task-146-projects-component-integration-contract.test.ts'],
    checklistArtifacts: ['docs/projects/projects-component-integration-checklist.md'],
    regressionScenarioIds: ['PROJ-01', 'PROJ-02'],
    regressionCoverageNote: 'direct',
  },
  {
    stack: 'company',
    waveTaskIds: ['TASK-190'],
    contractTestArtifacts: ['tests/features/company/task-149-company-component-integration-contract.test.ts'],
    checklistArtifacts: ['docs/company/company-component-integration-checklist.md'],
    regressionScenarioIds: ['COMP-01'],
    regressionCoverageNote: 'direct',
  },
  {
    stack: 'participants',
    waveTaskIds: ['TASK-190'],
    contractTestArtifacts: ['tests/features/participants/task-158-participants-stack-integration-contract.test.ts'],
    checklistArtifacts: ['docs/participants/participants-stack-integration-checklist.md'],
    regressionScenarioIds: ['COMP-01'],
    regressionCoverageNote: 'direct via company scenario',
  },
  {
    stack: 'meetings/forms-dialogs',
    waveTaskIds: ['TASK-191'],
    contractTestArtifacts: ['tests/features/meetings/task-134-meetings-forms-dialogs-integration-contract.test.ts'],
    checklistArtifacts: ['docs/meetings/meetings-forms-dialogs-integration-checklist.md'],
    regressionScenarioIds: ['MEET-01', 'MEET-02'],
    regressionCoverageNote: 'direct',
  },
  {
    stack: 'meetings/realtime',
    waveTaskIds: ['TASK-192'],
    contractTestArtifacts: [
      'tests/features/meetings/task-131-meetings-chat-integration-contract.test.ts',
      'tests/features/meetings/task-125-meetings-recording-integration-contract.test.ts',
    ],
    checklistArtifacts: [
      'docs/meetings/meetings-chat-integration-checklist.md',
      'docs/meetings/meetings-recording-integration-checklist.md',
    ],
    regressionScenarioIds: ['MEET-03'],
    regressionCoverageNote: 'direct',
  },
  {
    stack: 'ai-chat',
    waveTaskIds: ['TASK-193'],
    contractTestArtifacts: ['tests/features/ai-chat/task-140-ai-chat-component-integration-contract.test.ts'],
    checklistArtifacts: ['docs/ai-chat/ai-chat-component-integration-checklist.md'],
    regressionScenarioIds: ['AI-01', 'AI-02'],
    regressionCoverageNote: 'direct',
  },
  {
    stack: 'notifications',
    waveTaskIds: ['TASK-193'],
    contractTestArtifacts: ['tests/features/notifications/task-143-notifications-component-integration-contract.test.ts'],
    checklistArtifacts: ['docs/notifications/notifications-component-integration-checklist.md'],
    regressionScenarioIds: [],
    regressionCoverageNote: 'indirect via feature checklist',
  },
  {
    stack: 'integrations',
    waveTaskIds: ['TASK-194'],
    contractTestArtifacts: ['tests/features/integrations/task-155-integrations-component-integration-contract.test.ts'],
    checklistArtifacts: ['docs/integrations/integrations-component-integration-checklist.md'],
    regressionScenarioIds: ['PROJ-02'],
    regressionCoverageNote: 'direct via project details scenario',
  },
  {
    stack: 'share',
    waveTaskIds: ['TASK-195'],
    contractTestArtifacts: ['tests/features/share/task-161-share-stack-integration-contract.test.ts'],
    checklistArtifacts: ['docs/share/share-stack-integration-checklist.md'],
    regressionScenarioIds: ['MEET-03', 'PROJ-02'],
    regressionCoverageNote: 'direct via meeting/project details scenarios',
  },
  {
    stack: 'upload-meeting',
    waveTaskIds: ['TASK-195'],
    contractTestArtifacts: ['tests/features/upload-meeting/task-164-upload-meeting-stack-integration-contract.test.ts'],
    checklistArtifacts: ['docs/upload-meeting/upload-meeting-stack-integration-checklist.md'],
    regressionScenarioIds: ['MEET-02'],
    regressionCoverageNote: 'direct',
  },
  {
    stack: 'help-center',
    waveTaskIds: ['TASK-196'],
    contractTestArtifacts: ['tests/features/help-center/task-167-help-center-stack-integration-contract.test.ts'],
    checklistArtifacts: ['docs/help-center/help-center-stack-integration-checklist.md'],
    regressionScenarioIds: [],
    regressionCoverageNote: 'indirect via feature checklist',
  },
];

const getScenarioBlock = (content: string, scenarioId: string): string => {
  const escapedScenario = scenarioId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const scenarioRegex = new RegExp(`### ${escapedScenario}[\\s\\S]*?(?=\\n### |\\n## |$)`);
  const match = content.match(scenarioRegex);

  expect(match).not.toBeNull();
  return match![0];
};

describe('TASK-197 Wave E integration stabilization', () => {
  const tasksJson = JSON.parse(fs.readFileSync(tasksPath, 'utf8')) as { tasks: TaskItem[] };
  const taskMap = new Map(tasksJson.tasks.map((task) => [task.id, task]));
  const regressionChecklist = fs.readFileSync(regressionChecklistPath, 'utf8');

  it('keeps dependency chain valid and confirms Wave E refactor prerequisites are done', () => {
    const task197 = taskMap.get('TASK-197');
    expect(task197).toBeDefined();
    expect(task197?.dependencies).toContain('TASK-196');
    expect(taskMap.get('TASK-196')?.status).toBe('done');
    expect(task197?.status === 'pending' || task197?.status === 'done').toBe(true);

    for (let value = 188; value <= 196; value += 1) {
      const taskId = `TASK-${String(value).padStart(3, '0')}`;
      expect(taskMap.get(taskId)?.status).toBe('done');
    }

    WAVE_E_STACK_MATRIX.forEach((entry) => {
      entry.waveTaskIds.forEach((taskId) => {
        expect(taskMap.get(taskId)?.status).toBe('done');
      });
    });
  });

  it('keeps contract test and checklist artifacts for every Wave E stack', () => {
    expect(fs.existsSync(task197ReportPath)).toBe(true);

    WAVE_E_STACK_MATRIX.forEach((entry) => {
      entry.contractTestArtifacts.forEach((artifactPath) => {
        expect(artifactPath).toMatch(/^tests\/.+\.test\.ts$/);
        expect(artifactPath).toContain('integration-contract');
        expect(fs.existsSync(path.resolve(repoRoot, artifactPath))).toBe(true);
      });

      entry.checklistArtifacts.forEach((artifactPath) => {
        expect(artifactPath).toMatch(/^docs\/.+\.md$/);
        expect(artifactPath).toContain('integration-checklist');
        expect(fs.existsSync(path.resolve(repoRoot, artifactPath))).toBe(true);
      });
    });
  });

  it('cross-checks Wave E stack coverage against TASK-005 frozen-layout regression scenarios', () => {
    expect(regressionChecklist).toContain('# Manual Regression Checklist (Frozen Layout)');

    const coveredScenarioIds = new Set<string>();

    WAVE_E_STACK_MATRIX.forEach((entry) => {
      if (entry.regressionScenarioIds.length === 0) {
        expect(entry.regressionCoverageNote).toContain('indirect');
        return;
      }

      entry.regressionScenarioIds.forEach((scenarioId) => {
        coveredScenarioIds.add(scenarioId);
        const scenarioBlock = getScenarioBlock(regressionChecklist, scenarioId);

        expect(scenarioBlock).toContain('- Ожидается:');
        expect(scenarioBlock).toContain('- Visual:');
        expect(scenarioBlock).toContain('no DOM/layout changes');
      });
    });

    REQUIRED_TASK_005_SCENARIOS.forEach((scenarioId) => {
      expect(coveredScenarioIds.has(scenarioId)).toBe(true);
    });
  });
});
