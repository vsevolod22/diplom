import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, test } from '@jest/globals';
import { composeRefs } from '../../../src/shared/utils/composeRefs/composeRefs';

const repoRoot = path.resolve(__dirname, '../../../');
const srcRoot = path.resolve(repoRoot, 'src');
const legacyComposeRefsPath = path.resolve(repoRoot, 'src/shared/utils/compose-refs.ts');
const sharedUtilsIndexPath = path.resolve(repoRoot, 'src/shared/utils/index.ts');
const sourceFilePattern = /\.(ts|tsx|js|jsx|mjs|cjs)$/;

function listSourceFiles(dirPath: string): string[] {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const entryPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...listSourceFiles(entryPath));
      continue;
    }

    if (sourceFilePattern.test(entry.name)) {
      files.push(entryPath);
    }
  }

  return files;
}

describe('TASK-047 composeRefs deduplication', () => {
  test('legacy compose-refs utility file is removed', () => {
    expect(fs.existsSync(legacyComposeRefsPath)).toBe(false);
  });

  test('source modules do not import the legacy compose-refs path', () => {
    const sourceFiles = listSourceFiles(srcRoot);
    const legacyImportFiles = sourceFiles.filter((filePath) => {
      const source = fs.readFileSync(filePath, 'utf8');

      return (
        source.includes("'@/shared/utils/compose-refs'") ||
        source.includes('"@/shared/utils/compose-refs"') ||
        source.includes('/compose-refs')
      );
    });

    expect(legacyImportFiles).toEqual([]);
  });

  test('shared utils barrel re-exports composeRefs from the canonical module', () => {
    const source = fs.readFileSync(sharedUtilsIndexPath, 'utf8');

    expect(source).toContain("export * from './composeRefs/composeRefs';");
    expect(source).not.toContain("export * from './compose-refs';");
  });

  test('composeRefs keeps ref forwarding and cleanup behavior', () => {
    const objectRef: { current: { id: string } | null } = { current: null };
    const callbackCalls: Array<{ id: string } | null> = [];
    let cleanupCalled = false;

    const callbackRef = (node: { id: string } | null) => {
      callbackCalls.push(node);
      return () => {
        cleanupCalled = true;
      };
    };

    const composedRef = composeRefs(objectRef, callbackRef);
    const node = { id: 'task-047-node' };
    const cleanup = composedRef(node);

    expect(objectRef.current).toEqual(node);
    expect(callbackCalls).toEqual([node]);
    expect(typeof cleanup).toBe('function');

    if (typeof cleanup === 'function') {
      cleanup();
    }

    expect(cleanupCalled).toBe(true);
    expect(objectRef.current).toBeNull();
  });
});
