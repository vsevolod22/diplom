import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const checklistPath = path.resolve(repoRoot, 'docs/tech-debt/wave-d-layer-boundary-checklist.md');

const requiredLayerSections = [
  '### WAVED-L1',
  '### WAVED-L2',
  '### WAVED-L3',
  '### WAVED-L4',
  '### WAVED-L5',
];

describe('TASK-183 Wave D layer boundary checklist document', () => {
  let checklist = '';

  beforeAll(() => {
    checklist = fs.readFileSync(checklistPath, 'utf8');
  });

  test('contains checklist sections for all target layers', () => {
    requiredLayerSections.forEach((sectionId) => {
      expect(checklist).toContain(sectionId);
    });

    expect(checklist).toContain('`src/app/**`');
    expect(checklist).toContain('`src/pages/**`');
    expect(checklist).toContain('`src/features/**`');
    expect(checklist).toContain('`src/shared/**`');
  });

  test('contains reproducible audit commands and evidence references', () => {
    expect(checklist).toContain('`pnpm run check:layer-boundaries`');
    expect(checklist).toContain('`pnpm exec jest tests/infrastructure/task-183-wave-d-boundary-audit.test.ts --runInBand`');
    expect(checklist).toContain('`pnpm exec tsc --noEmit`');
    expect(checklist).toContain('`pnpm exec jest`');
    expect(checklist).toContain('tests/infrastructure/task-183-wave-d-boundary-audit.test.ts');
  });

  test('documents closure of the former technical-debt exception without unrelated regressions', () => {
    expect(checklist).toContain('## Technical Debt Exceptions (Owner/ETA)');
    expect(checklist).toContain('`TD-183-1`');
    expect(checklist).toContain('`TASK-232`');
    expect(checklist).toContain('открытых cross-feature deep-import exceptions нет');
    expect(checklist).not.toContain('src/features/meetings/model/api/use-create-meeting.ts');
    expect(checklist).not.toContain('src/pages/dashboard/settings/SettingsPage.tsx');
    expect(checklist).not.toContain('src/pages/dashboard/company/model/hooks/use-company-page-model.ts');
  });
});
