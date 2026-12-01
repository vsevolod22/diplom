import fs from 'node:fs';
import path from 'node:path';

const repoRoot = process.cwd();
const docPath = path.join(repoRoot, 'docs', 'kubb', 'generated-query-usage-rules.md');
const releaseReadinessDocPath = path.join(repoRoot, 'docs', 'kubb', 'api-layer-release-readiness.md');

describe('TASK-KUBB-005 generated query usage rules', () => {
  test('document defines A/B/C criteria and wave mapping', () => {
    const doc = fs.readFileSync(docPath, 'utf8');

    expect(doc).toContain('Class A: direct generated primitive or domain-named re-export');
    expect(doc).toContain('Class B: thin feature wrapper on top of generated primitives');
    expect(doc).toContain('Class C: manual orchestration must stay');
    expect(doc).toContain('Wave 2');
    expect(doc).toContain('Wave 3');
    expect(doc).toContain('Wave 4');
    expect(doc).toContain('Wave 5');
    expect(doc).toContain('docs/kubb/migration-register.md');
    expect(doc).toContain('docs/rpd.refactoring.md');
  });

  test('document includes real-code examples for direct use, thin wrapper, and manual orchestration', () => {
    const doc = fs.readFileSync(docPath, 'utf8');

    expect(doc).toContain('src/features/notifications/model/api/use-archive-notification.ts');
    expect(doc).toContain('src/features/auth/model/api/users/use-current-user.ts');
    expect(doc).toContain('src/features/notifications/model/api/use-notifications-query.ts');
    expect(doc).toContain('src/features/meetings/core/model/api/use-delete-meeting.ts');
    expect(doc).toContain('src/features/meetings/core/model/api/use-meeting-summary.ts');
    expect(doc).toContain('useGetApiV1AuthUsersMe');
    expect(doc).toContain('useQuery(currentUserQueryOptions())');
    expect(doc).toContain('optimisticallyRemoveMeeting(meetingId)');
  });

  test('release-readiness doc links to the generated query usage guide', () => {
    const doc = fs.readFileSync(releaseReadinessDocPath, 'utf8');

    expect(doc).toContain('docs/kubb/generated-query-usage-rules.md');
  });
});
