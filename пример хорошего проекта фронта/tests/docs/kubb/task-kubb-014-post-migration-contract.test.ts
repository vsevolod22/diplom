import fs from 'node:fs';
import path from 'node:path';

const repoRoot = process.cwd();
const docPath = path.join(repoRoot, 'docs', 'kubb', 'post-migration-contract.md');

describe('TASK-KUBB-014 post-migration contract', () => {
  test('documents verification baseline and final boundary split', () => {
    const doc = fs.readFileSync(docPath, 'utf8');

    expect(doc).toContain('pnpm exec kubb generate --config kubb.config.ts');
    expect(doc).toContain('pnpm run typecheck');
    expect(doc).toContain('pnpm run build');
    expect(doc).toContain('## Final State By Boundary Type');
    expect(doc).toContain('### Direct codegen or near-direct generated usage');
    expect(doc).toContain('### Thin wrappers that intentionally remain');
    expect(doc).toContain('### Manual boundaries that remain by design');
  });

  test('lists remaining manual boundaries with reasons and future contract rules', () => {
    const doc = fs.readFileSync(docPath, 'utf8');

    expect(doc).toContain('src/features/meetings/core/model/api/use-delete-meeting.ts');
    expect(doc).toContain('src/features/meetings/core/model/api/use-meeting-summary.ts');
    expect(doc).toContain('src/features/projects/model/api/use-delete-project.ts');
    expect(doc).toContain('src/pages/dashboard/meeting/upload/model/hooks/use-meeting-mutations.ts');
    expect(doc).toContain('src/shared/api/request-client.ts');
    expect(doc).toContain('src/shared/api/query-key-utils.ts');
    expect(doc).toContain('generated Kubb primitives are now the default transport/query foundation');
  });
});
