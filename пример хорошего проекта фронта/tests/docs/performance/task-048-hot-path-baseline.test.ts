import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = process.cwd();
const reportPath = path.resolve(repoRoot, 'docs/performance/hot-path-baseline.md');

const metricCommands: Record<string, string> = {
  CREATE_useListProjects:
    "rg -n \"useListProjects\\\\(\" src/features/meetings/form/use-meeting-form-entities.ts | wc -l | tr -d ' '",
  CREATE_useProjectUsers:
    "rg -n \"useProjectUsers\\\\(\" src/features/meetings/form/use-meeting-form-entities.ts | wc -l | tr -d ' '",
  CREATE_useListCompanyUsers:
    "rg -n \"useListCompanyUsers\\\\(\" src/features/meetings/form/use-meeting-form-entities.ts | wc -l | tr -d ' '",
  CREATE_editMeetingQuery:
    "rg -n \"rqClient\\\\.useQuery\\\\(\" src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts | wc -l | tr -d ' '",
  VIEW_useCurrentUser_calls:
    "rg -n \"useCurrentUser\\\\(\" src/pages/dashboard/meeting/view/MeetingPage.tsx | wc -l | tr -d ' '",
  VIEW_useMeetingDetails_query:
    "rg -n \"rqClient\\\\.useQuery\\\\(\" src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts | wc -l | tr -d ' '",
  VIEW_useMeetingChat_calls:
    "rg -n \"useMeetingChat\\\\(\" src/pages/dashboard/meeting/view/MeetingPage.tsx | wc -l | tr -d ' '",
  AUTH_userLoader_me_endpoint:
    "rg -n \"'/api/v1/auth/users/me/'\" src/app/providers/Router/loader/userLoader.tsx | wc -l | tr -d ' '",
  AUTH_useCurrentUser_kubbCall:
    "rg -n \"getApiV1AuthUsersMe\\\\(\" src/features/auth/model/api/users/use-current-user.ts | wc -l | tr -d ' '",
  AI_useGetLatestThread:
    "rg -n \"useGetLatestThreadId\\\\(\" src/features/ai-chat/model/useAiChat.ts | wc -l | tr -d ' '",
  AI_useGetThreadMessages:
    "rg -n \"useGetThreadMessages\\\\(\" src/features/ai-chat/model/useAiChat.ts | wc -l | tr -d ' '",
  AI_useSendAiMessage:
    "rg -n \"useSendAiMessage\\\\(\" src/features/ai-chat/model/useAiChat.ts | wc -l | tr -d ' '",
  AI_connect_callsites:
    "rg -n \"ensureSocket\\\\(\\\\)\\\\.connect\\\\(\" src/features/ai-chat/model/useAiChat.ts | wc -l | tr -d ' '",
  AI_useAiChat_useEffect:
    "rg -n \"useEffect\\\\(\" src/features/ai-chat/model/useAiChat.ts | wc -l | tr -d ' '",
  AI_useAiChat_setMessages:
    "rg -n \"setMessages\\\\(\" src/features/ai-chat/model/useAiChat.ts | wc -l | tr -d ' '",
  AI_useAiChat_setThreadId:
    "rg -n \"setThreadId\\\\(\" src/features/ai-chat/model/useAiChat.ts | wc -l | tr -d ' '",
  AI_AskAiWidget_useEffect:
    "rg -n \"useEffect\\\\(\" src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx | wc -l | tr -d ' '",
  AI_AskAiWidget_memo_components:
    "rg -n \"^const .* = memo\\\\(\" src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx | wc -l | tr -d ' '",
  VIEW_MeetingPage_useState:
    "rg -n \"useState\\\\(\" src/pages/dashboard/meeting/view/MeetingPage.tsx | wc -l | tr -d ' '",
  VIEW_MeetingPage_useEffect:
    "rg -n \"useEffect\\\\(\" src/pages/dashboard/meeting/view/MeetingPage.tsx | wc -l | tr -d ' '",
};

const requiredHotspotFiles = [
  'src/pages/dashboard/meeting/create/model/hooks/use-create-meetings-page-create-model.ts',
  'src/features/meetings/form/use-meeting-form-entities.ts',
  'src/pages/dashboard/meeting/view/MeetingPage.tsx',
  'src/pages/dashboard/meeting/view/model/hooks/useMeetingDetails.ts',
  'src/app/providers/Router/loader/userLoader.tsx',
  'src/features/auth/model/api/users/use-current-user.ts',
  'src/features/ai-chat/model/useAiChat.ts',
  'src/features/ai-chat/modules/AskAiWidget/AskAiWidget.tsx',
];

function sh(command: string): string {
  try {
    return execSync(command, {
      cwd: repoRoot,
      encoding: 'utf8',
      shell: '/bin/bash',
    }).trim();
  } catch (error) {
    const execError = error as NodeJS.ErrnoException & { status?: number; stdout?: Buffer | string };
    const stdout =
      typeof execError.stdout === 'string' ? execError.stdout : execError.stdout?.toString('utf8') ?? '';

    if (execError.code === 'EPERM' && execError.status === 0) {
      return stdout.trim();
    }

    throw error;
  }
}

function parseMetric(report: string, metricId: string): number {
  const row = report
    .split('\n')
    .map((line) => line.trim())
    .find((line) => line.startsWith(`| \`${metricId}\` |`));

  expect(row).toBeDefined();

  const cells = row!
    .split('|')
    .map((cell) => cell.trim())
    .filter(Boolean);

  expect(cells.length).toBeGreaterThanOrEqual(2);

  return Number(cells[1]);
}

describe('TASK-048 hot-path baseline report', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains measurement metadata and required sections', () => {
    expect(report).toMatch(/- Measured at: \*\*\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC\*\*/);
    expect(report).toContain('Node: `');
    expect(report).toContain('pnpm: `');
    expect(report).toContain('## Metrics Snapshot');
    expect(report).toContain('## Hotspot Files');
    expect(report).toContain('## Воспроизводимые команды');
    expect(report).toContain('## Baseline Notes');
  });

  test('raw metrics are reproducible from source code', () => {
    Object.entries(metricCommands).forEach(([metricId, command]) => {
      const expectedValue = Number(sh(command));
      const reportValue = parseMetric(report, metricId);
      expect(reportValue).toBe(expectedValue);
    });
  });

  test('derived totals are internally consistent', () => {
    const createTotal = parseMetric(report, 'CREATE_request_entry_points_total');
    const viewTotal = parseMetric(report, 'VIEW_request_entry_points_total');
    const authTotal = parseMetric(report, 'AUTH_me_request_sources_total');
    const aiTotal = parseMetric(report, 'AI_request_entry_points_total');

    expect(createTotal).toBe(
      parseMetric(report, 'CREATE_useListProjects') +
        parseMetric(report, 'CREATE_useProjectUsers') +
        parseMetric(report, 'CREATE_useListCompanyUsers') +
        parseMetric(report, 'CREATE_editMeetingQuery'),
    );

    expect(viewTotal).toBe(
      parseMetric(report, 'VIEW_useCurrentUser_calls') +
        parseMetric(report, 'VIEW_useMeetingDetails_query') +
        parseMetric(report, 'VIEW_useMeetingChat_calls'),
    );

    expect(authTotal).toBe(
      parseMetric(report, 'AUTH_userLoader_me_endpoint') + parseMetric(report, 'AUTH_useCurrentUser_kubbCall'),
    );

    expect(aiTotal).toBe(
      parseMetric(report, 'AI_useGetLatestThread') +
        parseMetric(report, 'AI_useGetThreadMessages') +
        parseMetric(report, 'AI_useSendAiMessage') +
        parseMetric(report, 'AI_connect_callsites'),
    );
  });

  test('hotspot file list covers all target modules for the baseline', () => {
    requiredHotspotFiles.forEach((filePath) => {
      expect(report).toContain(`- \`${filePath}\``);
    });
  });
});
