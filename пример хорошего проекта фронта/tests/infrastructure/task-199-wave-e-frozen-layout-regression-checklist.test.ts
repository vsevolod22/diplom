import fs from 'node:fs';
import path from 'node:path';

type TaskItem = {
  id: string;
  status: string;
  dependencies: string[];
};

type WaveEStackEntry = {
  stack: string;
  waveTaskIds: string[];
  scenarioIds: string[];
  checklistArtifacts: string[];
  contractTestArtifacts: string[];
};

const repoRoot = path.resolve(__dirname, '../..');
const tasksPath = path.resolve(repoRoot, 'docs/tasks/tasks.json');
const checklistPath = path.resolve(repoRoot, 'docs/ui/regression-checklist.md');
const task199ReportPath = path.resolve(repoRoot, 'docs/tech-debt/wave-e-frozen-layout-regression-checklist.md');

const WAVE_E_STACK_MATRIX: WaveEStackEntry[] = [
  {
    stack: 'auth',
    waveTaskIds: ['TASK-188'],
    scenarioIds: ['AUTH-01', 'AUTH-02'],
    checklistArtifacts: ['docs/auth/auth-component-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/auth/task-152-auth-component-integration-contract.test.ts'],
  },
  {
    stack: 'dashboard',
    waveTaskIds: ['TASK-188'],
    scenarioIds: ['DASH-01'],
    checklistArtifacts: ['docs/dashboard/dashboard-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/dashboard/task-104-dashboard-integration-contract.test.ts'],
  },
  {
    stack: 'projects',
    waveTaskIds: ['TASK-189'],
    scenarioIds: ['PROJ-01', 'PROJ-02'],
    checklistArtifacts: ['docs/projects/projects-component-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/projects/task-146-projects-component-integration-contract.test.ts'],
  },
  {
    stack: 'company',
    waveTaskIds: ['TASK-190'],
    scenarioIds: ['COMP-01'],
    checklistArtifacts: ['docs/company/company-component-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/company/task-149-company-component-integration-contract.test.ts'],
  },
  {
    stack: 'participants',
    waveTaskIds: ['TASK-190'],
    scenarioIds: ['COMP-01'],
    checklistArtifacts: ['docs/participants/participants-stack-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/participants/task-158-participants-stack-integration-contract.test.ts'],
  },
  {
    stack: 'meetings/forms-dialogs',
    waveTaskIds: ['TASK-191'],
    scenarioIds: ['MEET-01', 'MEET-02'],
    checklistArtifacts: ['docs/meetings/meetings-forms-dialogs-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/meetings/task-134-meetings-forms-dialogs-integration-contract.test.ts'],
  },
  {
    stack: 'meetings/realtime (chat+recording+comments)',
    waveTaskIds: ['TASK-192'],
    scenarioIds: ['MEET-03'],
    checklistArtifacts: [
      'docs/meetings/meetings-chat-integration-checklist.md',
      'docs/meetings/meetings-recording-integration-checklist.md',
    ],
    contractTestArtifacts: [
      'tests/features/meetings/task-131-meetings-chat-integration-contract.test.ts',
      'tests/features/meetings/task-125-meetings-recording-integration-contract.test.ts',
    ],
  },
  {
    stack: 'ai-chat',
    waveTaskIds: ['TASK-193'],
    scenarioIds: ['AI-01', 'AI-02'],
    checklistArtifacts: ['docs/ai-chat/ai-chat-component-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/ai-chat/task-140-ai-chat-component-integration-contract.test.ts'],
  },
  {
    stack: 'notifications',
    waveTaskIds: ['TASK-193'],
    scenarioIds: ['NOTIF-01'],
    checklistArtifacts: ['docs/notifications/notifications-component-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/notifications/task-143-notifications-component-integration-contract.test.ts'],
  },
  {
    stack: 'integrations',
    waveTaskIds: ['TASK-194'],
    scenarioIds: ['PROJ-02'],
    checklistArtifacts: ['docs/integrations/integrations-component-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/integrations/task-155-integrations-component-integration-contract.test.ts'],
  },
  {
    stack: 'share',
    waveTaskIds: ['TASK-195'],
    scenarioIds: ['MEET-03', 'PROJ-02'],
    checklistArtifacts: ['docs/share/share-stack-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/share/task-161-share-stack-integration-contract.test.ts'],
  },
  {
    stack: 'upload-meeting',
    waveTaskIds: ['TASK-195'],
    scenarioIds: ['MEET-02'],
    checklistArtifacts: ['docs/upload-meeting/upload-meeting-stack-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/upload-meeting/task-164-upload-meeting-stack-integration-contract.test.ts'],
  },
  {
    stack: 'help-center',
    waveTaskIds: ['TASK-196'],
    scenarioIds: ['HELP-01'],
    checklistArtifacts: ['docs/help-center/help-center-stack-integration-checklist.md'],
    contractTestArtifacts: ['tests/features/help-center/task-167-help-center-stack-integration-contract.test.ts'],
  },
];

const getScenarioBlock = (content: string, scenarioId: string): string => {
  const escapedScenario = scenarioId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const scenarioRegex = new RegExp(`### ${escapedScenario}[\\s\\S]*?(?=\\n### |\\n## |$)`);
  const match = content.match(scenarioRegex);

  expect(match).not.toBeNull();
  return match![0];
};

describe('TASK-199 Wave E frozen-layout regression checklist', () => {
  const tasksJson = JSON.parse(fs.readFileSync(tasksPath, 'utf8')) as { tasks: TaskItem[] };
  const taskMap = new Map(tasksJson.tasks.map((task) => [task.id, task]));
  const checklist = fs.readFileSync(checklistPath, 'utf8');

  test('keeps dependency chain valid for checklist refresh task', () => {
    const task199 = taskMap.get('TASK-199');
    expect(task199).toBeDefined();
    expect(task199?.dependencies).toContain('TASK-198');
    expect(taskMap.get('TASK-198')?.status).toBe('done');
    expect(task199?.status === 'pending' || task199?.status === 'done').toBe(true);

    for (let value = 188; value <= 198; value += 1) {
      const taskId = `TASK-${String(value).padStart(3, '0')}`;
      expect(taskMap.get(taskId)?.status).toBe('done');
    }

    WAVE_E_STACK_MATRIX.forEach((entry) => {
      entry.waveTaskIds.forEach((taskId) => {
        expect(taskMap.get(taskId)?.status).toBe('done');
      });
    });
  });

  test('covers all Wave E feature stacks in TASK-005 checklist update', () => {
    expect(checklist).toContain('## Волна E Feature Stack Coverage (TASK-199)');
    expect(checklist).toContain('## Волна E Feature Stack Run Template (TASK-199)');

    WAVE_E_STACK_MATRIX.forEach((entry) => {
      expect(checklist).toContain(`| \`${entry.stack}\` |`);
    });

    const allScenarioIds = Array.from(new Set(WAVE_E_STACK_MATRIX.flatMap((entry) => entry.scenarioIds)));
    allScenarioIds.forEach((scenarioId) => {
      const scenarioBlock = getScenarioBlock(checklist, scenarioId);

      expect(scenarioBlock).toContain('- Ожидается:');
      expect(scenarioBlock).toContain('- Visual:');
      expect(scenarioBlock).toContain('no DOM/layout changes');
    });
  });

  test('keeps checklist/report links valid for feature checklist and contract test artifacts', () => {
    expect(fs.existsSync(task199ReportPath)).toBe(true);

    WAVE_E_STACK_MATRIX.forEach((entry) => {
      entry.checklistArtifacts.forEach((artifactPath) => {
        expect(artifactPath).toMatch(/^docs\/.+\.md$/);
        expect(artifactPath).toContain('integration-checklist');
        expect(checklist).toContain(`\`${artifactPath}\``);
        expect(fs.existsSync(path.resolve(repoRoot, artifactPath))).toBe(true);
      });

      entry.contractTestArtifacts.forEach((artifactPath) => {
        expect(artifactPath).toMatch(/^tests\/features\/.+\.test\.ts$/);
        expect(artifactPath).toContain('integration-contract');
        expect(checklist).toContain(`\`${artifactPath}\``);
        expect(fs.existsSync(path.resolve(repoRoot, artifactPath))).toBe(true);
      });
    });
  });
});
