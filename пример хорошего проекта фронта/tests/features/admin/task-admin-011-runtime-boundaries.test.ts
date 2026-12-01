import fs from 'node:fs';
import path from 'node:path';

const { findAdminBoundaryViolations } = require('../../../scripts/check-admin-boundaries.cjs');

const repoRoot = process.cwd();
const tasksPath = path.join(repoRoot, 'docs/tasks.admin.json');
const progressPath = path.join(repoRoot, 'docs/progress-admin.md');
const rpdPath = path.join(repoRoot, 'docs/rpd.admin.md');
const matrixPath = path.join(repoRoot, 'docs/admin/admin-execution-matrix.md');

describe('TASK-ADMIN-011 runtime/docs/public API sync', () => {
  it('keeps admin runtime consumers on sanctioned public APIs only', () => {
    const result = findAdminBoundaryViolations({ projectRoot: repoRoot });

    expect(result.violations).toEqual([]);
  });

  it('documents the final admin runtime boundaries and compatibility status', () => {
    const rpd = fs.readFileSync(rpdPath, 'utf8');
    const matrix = fs.readFileSync(matrixPath, 'utf8');

    expect(rpd).toContain('### Wave ADMIN-G — verification + docs sync');
    expect(rpd).toContain('`src/features/admin/index.ts`');
    expect(rpd).toContain('`src/pages/admin/index.ts`');
    expect(rpd).toContain('`scripts/check-admin-boundaries.cjs`');

    expect(matrix).toContain('## 7. Final runtime/public API boundaries');
    expect(matrix).toContain('`@/features/admin`');
    expect(matrix).toContain('`@/pages/admin`');
    expect(matrix).toContain('No admin-specific compatibility shims remain');
  });

  it('marks the cleanup task done and records the result in admin progress', () => {
    const tasks = JSON.parse(fs.readFileSync(tasksPath, 'utf8')) as {
      tasks: Array<{ id: string; status: string }>;
    };
    const progress = fs.readFileSync(progressPath, 'utf8');
    const task = tasks.tasks.find((entry) => entry.id === 'TASK-ADMIN-011');

    expect(task?.status).toBe('done');
    expect(progress).toContain('## 2026-04-04 — TASK-ADMIN-011 runtime/docs/public API sync');
    expect(progress).toContain('`pnpm run check:admin-boundaries`');
  });
});
