import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../');
const useQueryPath = path.resolve(repoRoot, 'src/shared/hooks/useQuery/useQuery.ts');
const useQueryModulesPath = path.resolve(repoRoot, 'src/shared/hooks/useQuery/model/modules');

describe('TASK-115 shared hooks+utils internal decomposition contracts', () => {
  it('useQuery composes request lifecycle via model/modules helpers', () => {
    const source = fs.readFileSync(useQueryPath, 'utf8');

    expect(source).toContain("from './model/modules/query-data';");
    expect(source).toContain("from './model/modules/query-refetch-interval';");
    expect(source).toContain("from './model/modules/query-request-action';");
    expect(source).toContain("from './model/modules/query-retry';");

    expect(source).toContain('startQueryRequestAction(action, {');
    expect(source).toContain('finishQueryRequestAction(action, {');
    expect(source).toContain(
      "intervalIdRef.current = scheduleQueryRefetch(options?.refetchInterval, () => request('refetch'));",
    );

    expect(source).not.toContain("typeof options?.retryDelay === 'function'");
    expect(source).not.toContain("if (action === 'init') setIsLoading(false);");
    expect(source).not.toContain("if (action === 'refetch') setIsRefetching(false);");
  });

  it('query lifecycle helpers are isolated inside shared hook model/modules', () => {
    const expectedFiles = [
      'query-data.ts',
      'query-refetch-interval.ts',
      'query-request-action.ts',
      'query-retry.ts',
    ];

    const files = fs.readdirSync(useQueryModulesPath).sort();

    expect(files).toEqual(expectedFiles);
  });
});
