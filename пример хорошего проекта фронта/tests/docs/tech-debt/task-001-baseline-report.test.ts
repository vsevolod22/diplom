import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = process.cwd();
const reportPath = path.resolve(repoRoot, 'docs/tech-debt/baseline-report.md');

const rgBase =
  "rg -n --no-heading -g '*.ts' -g '*.tsx' -g '*.js' -g '*.cjs' -g '*.mjs' -g '!node_modules/**' -g '!dist/**' -g '!src/shared/api/kubb/**'";
const rgFilesBase =
  "rg --files -g '*.ts' -g '*.tsx' -g '*.js' -g '*.cjs' -g '*.mjs' -g '!node_modules/**' -g '!dist/**' -g '!src/shared/api/kubb/**'";
const longFilesCommand =
  `${rgFilesBase} | while IFS= read -r f; do ` +
  `l=$(wc -l < "$f" | tr -d ' '); ` +
  `if [ "$l" -gt 700 ]; then printf '%s\\t%s\\n' "$l" "$f"; fi; ` +
  'done | sort -nr -k1,1';

function sh(command: string): string {
  try {
    return execSync(command, {
      cwd: repoRoot,
      encoding: 'utf8',
      shell: '/bin/bash',
    }).trimEnd();
  } catch (error) {
    const execError = error as NodeJS.ErrnoException & { status?: number; stdout?: Buffer | string };
    const stdout =
      typeof execError.stdout === 'string' ? execError.stdout : execError.stdout?.toString('utf8') ?? '';

    if (execError.code === 'EPERM' && execError.status === 0) {
      return stdout.trimEnd();
    }

    throw error;
  }
}

function parseTableCount(report: string, regex: RegExp): { occurrences: number; files: number } {
  const match = report.match(regex);
  expect(match).not.toBeNull();

  return {
    occurrences: Number(match![1]),
    files: Number(match![2]),
  };
}

function parseSectionPaths(report: string, sectionTitle: string): string[] {
  const escapedTitle = sectionTitle.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
  const sectionRegex = new RegExp(`## ${escapedTitle}\\n([\\s\\S]*?)(?:\\n## |$)`);
  const match = report.match(sectionRegex);
  expect(match).not.toBeNull();

  return match![1]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('- `'))
    .map((line) => {
      const pathMatch = line.match(/^- `([^`]+)`/);
      return pathMatch ? pathMatch[1] : null;
    })
    .filter((line): line is string => Boolean(line))
    .sort();
}

function listFromCommand(command: string): string[] {
  const output = sh(command);
  if (!output) {
    return [];
  }

  return output
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .sort();
}

describe('TASK-001 baseline report', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains measurement date and required sections', () => {
    expect(report).toMatch(/- Measured at: \*\*\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2} UTC\*\*/);
    expect(report).toContain('## Воспроизводимые команды');
    expect(report).toContain('## Files: @ts-nocheck');
    expect(report).toContain('## Files: as any');
    expect(report).toContain('## Files: any (word-boundary)');
    expect(report).toContain('## Files: hardcoded WS URL');
    expect(report).toContain('## Files: >700 lines');
  });

  test('table counts are reproducible via commands', () => {
    const tsNoCheck = parseTableCount(report, /\| `@ts-nocheck` \| (\d+) \| (\d+) \|/);
    const asAny = parseTableCount(report, /\| `as any` \| (\d+) \| (\d+) \|/);
    const anyWord = parseTableCount(report, /\| `any` \(word-boundary\) \| (\d+) \| (\d+) \|/);
    const wsUrl = parseTableCount(report, /\| hardcoded WS URL \(`wss\?:\/\/`\) \| (\d+) \| (\d+) \|/);
    const longFiles = parseTableCount(report, /\| files > 700 lines \| (\d+) \| (\d+) \|/);

    const tsNoCheckOccurrences = Number(sh(`${rgBase} '@ts-nocheck' . | wc -l`));
    const tsNoCheckFiles = Number(sh(`${rgBase} '@ts-nocheck' . | cut -d: -f1 | sort -u | wc -l`));

    const asAnyOccurrences = Number(sh(`${rgBase} 'as any' . | wc -l`));
    const asAnyFiles = Number(sh(`${rgBase} 'as any' . | cut -d: -f1 | sort -u | wc -l`));

    const anyOccurrences = Number(sh(`${rgBase} -w 'any' . | wc -l`));
    const anyFiles = Number(sh(`${rgBase} -w 'any' . | cut -d: -f1 | sort -u | wc -l`));

    const wsOccurrences = Number(sh(`${rgBase} 'wss?://' . | wc -l`));
    const wsFiles = Number(sh(`${rgBase} 'wss?://' . | cut -d: -f1 | sort -u | wc -l`));

    const longFilesCount = Number(sh(`${longFilesCommand} | wc -l`));

    expect(tsNoCheck).toEqual({ occurrences: tsNoCheckOccurrences, files: tsNoCheckFiles });
    expect(asAny).toEqual({ occurrences: asAnyOccurrences, files: asAnyFiles });
    expect(anyWord).toEqual({ occurrences: anyOccurrences, files: anyFiles });
    expect(wsUrl).toEqual({ occurrences: wsOccurrences, files: wsFiles });
    expect(longFiles).toEqual({ occurrences: longFilesCount, files: longFilesCount });
  });

  test('file lists in report match command output', () => {
    const tsNoCheckSection = parseSectionPaths(report, 'Files: @ts-nocheck');
    const asAnySection = parseSectionPaths(report, 'Files: as any');
    const anySection = parseSectionPaths(report, 'Files: any (word-boundary)');
    const wsSection = parseSectionPaths(report, 'Files: hardcoded WS URL');
    const longFilesSection = parseSectionPaths(report, 'Files: >700 lines');

    const tsNoCheckFiles = listFromCommand(`${rgBase} '@ts-nocheck' . | cut -d: -f1 | sed 's#^\\./##' | sort -u`);
    const asAnyFiles = listFromCommand(`${rgBase} 'as any' . | cut -d: -f1 | sed 's#^\\./##' | sort -u`);
    const anyFiles = listFromCommand(`${rgBase} -w 'any' . | cut -d: -f1 | sed 's#^\\./##' | sort -u`);
    const wsFiles = listFromCommand(`${rgBase} 'wss?://' . | cut -d: -f1 | sed 's#^\\./##' | sort -u`);
    const longFiles = listFromCommand(`${longFilesCommand} | cut -f2`);

    expect(tsNoCheckSection).toEqual(tsNoCheckFiles);
    expect(asAnySection).toEqual(asAnyFiles);
    expect(anySection).toEqual(anyFiles);
    expect(wsSection).toEqual(wsFiles);
    expect(longFilesSection).toEqual(longFiles);
  });
});
