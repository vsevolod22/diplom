import fs from 'node:fs';
import path from 'node:path';

const repoRoot = process.cwd();
const docPath = path.join(repoRoot, 'docs', 'kubb', 'cleanup-execution-matrix.md');

describe('TASK-KUBB-022 cleanup execution matrix final contract', () => {
  test('documents the verified remaining justified layers', () => {
    const doc = fs.readFileSync(docPath, 'utf8');

    expect(doc).toContain('## Post-Cleanup Contract For `TASK-KUBB-022`');
    expect(doc).toContain("find src -path '*/ports/*' -type f | sort");
    expect(doc).toContain("find src -path '*/adapters/*' -type f | sort");
    expect(doc).toContain('src/features/share/model/ports/share-api.port.ts');
    expect(doc).toContain('src/features/company/model/mappers/company-member.mappers.ts');
    expect(doc).toContain('src/features/meetings/form/model/adapters/meeting-form-dialog-dependencies.adapter.ts');
    expect(doc).toContain('src/features/meetings/todo/model/api/use-todo-project-assignees.ts');
    expect(doc).toContain('src/features/meetings/comments/model/api/chat-query-adapter.ts');
    expect(doc).toContain('src/pages/dashboard/meeting/view/model/modules/meeting-details-mapper.ts');
  });

  test('documents removed boilerplate groups and the stable post-cleanup rules', () => {
    const doc = fs.readFileSync(docPath, 'utf8');

    expect(doc).toContain('feature-internals.ts` is absent');
    expect(doc).toContain('notifications-access-token');
    expect(doc).toContain('auth-page-forms');
    expect(doc).toContain('dashboard-shell-adapter');
    expect(doc).toContain('New `port` or `adapter` files are allowed only for schema-gap shields');
    expect(doc).toContain('Thin wrappers around `useCurrentUser`, `useAuthStore`, `formatErrorMessage`');
    expect(doc).toContain('Generated Kubb contracts remain the transport source of truth');
  });
});
