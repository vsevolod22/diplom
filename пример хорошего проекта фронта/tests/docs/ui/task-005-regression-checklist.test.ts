import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/ui/regression-checklist.md');

const requiredRoutes = [
  '/auth/login',
  '/auth/register',
  '/auth/forgot-password',
  '/auth/reset-password',
  '/meetings',
  '/meetings/create',
  '/meetings/upload',
  '/meetings/:id',
  '/projects',
  '/projects/:projectId',
  '/company',
];

const requiredScenarios = [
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

function getScenarioBlock(content: string, scenarioId: string): string {
  const escapedId = scenarioId.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const scenarioRegex = new RegExp(`### ${escapedId}[\\s\\S]*?(?=\\n### |\\n## |$)`);
  const match = content.match(scenarioRegex);

  expect(match).not.toBeNull();
  return match![0];
}

describe('TASK-005 regression checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('covers critical route map for auth/meetings/projects/company/ai-chat', () => {
    expect(checklist).toContain('## Critical Route Map');

    requiredRoutes.forEach((route) => {
      expect(checklist).toContain(`\`${route}\``);
    });

    expect(checklist).toContain('ai-chat: `AskAiWidget` on `/meetings/:id` and `/projects/:projectId`');
  });

  test('defines expected result and visual freeze expectation for every scenario', () => {
    requiredScenarios.forEach((scenarioId) => {
      const scenarioBlock = getScenarioBlock(checklist, scenarioId);
      expect(scenarioBlock).toContain('- Ожидается:');
      expect(scenarioBlock).toContain('- Visual:');
      expect(scenarioBlock).toContain('no DOM/layout changes');
    });
  });

  test('contains primary run template for progress reporting', () => {
    expect(checklist).toContain('## Primary Run Template');
    expect(checklist).toContain('| Сценарий | Status (`PASS`/`FAIL`) | Notes |');

    requiredScenarios.forEach((scenarioId) => {
      expect(checklist).toContain(`| ${scenarioId} |`);
    });
  });
});
