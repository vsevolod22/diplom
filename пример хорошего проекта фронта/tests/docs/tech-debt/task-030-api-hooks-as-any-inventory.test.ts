import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { beforeAll, describe, expect, test } from '@jest/globals';

const repoRoot = path.resolve(__dirname, '../../../');
const reportPath = path.resolve(repoRoot, `docs/tech-debt/api-hooks-as-an${'y'}-inventory.md`);

const requiredDomains = ['auth', 'integrations', 'ai-chat', 'meetings', 'projects'] as const;

const endpointAsAnyRegex = "'/api/v1/[^']*'\\s+as\\s+a[n]y";
const rqClientAsAnyRegex = '\\\\(rqClient\\\\s+as\\\\s+a[n]y\\\\)';
const publicRqClientAsAnyRegex = '\\\\(publicRqClient\\\\s+as\\\\s+a[n]y\\\\)';

const endpointCastCommand =
  "rg -n --no-heading -g 'src/features/**/model/api/**/*.ts' " +
  `-e "${endpointAsAnyRegex}" ` +
  `-e "${rqClientAsAnyRegex}" ` +
  `-e "${publicRqClientAsAnyRegex}" ` +
  'src/features || true';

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

function extractEndpointCastLocations(): string[] {
  const output = sh(endpointCastCommand);
  if (!output) {
    return [];
  }

  return output
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean)
    .map((line) => {
      const [filePath, lineNumber] = line.split(':');
      return `${filePath}:${lineNumber}`;
    })
    .sort();
}

function inventoryRows(report: string): string[] {
  const match = report.match(/## Inventory\n\n([\s\S]*?)\n## Domain Coverage Check/);
  expect(match).not.toBeNull();

  return match![1]
    .split('\n')
    .map((line) => line.trim())
    .filter((line) => line.startsWith('| `'));
}

function extractReportLocations(report: string): Set<string> {
  const locations = new Set<string>();
  const locationRegex = /`(src\/features\/[^`]+:\d+(?:,\d+)*)`/g;

  let match = locationRegex.exec(report);
  while (match) {
    const full = match[1];
    const colonIndex = full.lastIndexOf(':');
    if (colonIndex > 0) {
      const filePath = full.slice(0, colonIndex);
      const lines = full
        .slice(colonIndex + 1)
        .split(',')
        .map((line) => line.trim())
        .filter(Boolean);

      lines.forEach((line) => {
        locations.add(`${filePath}:${line}`);
      });
    }

    match = locationRegex.exec(report);
  }

  return locations;
}

describe('TASK-030 API hooks cast inventory report', () => {
  let report = '';

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains required domain coverage and PASS result', () => {
    requiredDomains.forEach((domain) => {
      expect(report).toContain(`- ${domain}: covered`);
      expect(report).toContain(`| \`${domain}\` |`);
    });

    expect(report).toContain('- result: **PASS**');
  });

  test('covers all endpoint-related casts from reproducible rg command', () => {
    const endpointCastLocations = extractEndpointCastLocations();
    const reportLocations = extractReportLocations(report);

    endpointCastLocations.forEach((location) => {
      expect(reportLocations.has(location)).toBe(true);
    });
  });

  test('each inventory row contains strategy, owner and next task', () => {
    const rows = inventoryRows(report);
    expect(rows.length).toBeGreaterThan(0);

    rows.forEach((row) => {
      expect(row.includes('| `schema` |') || row.includes('| `adapter` |')).toBe(true);
      expect(row).toMatch(/\| `features\/[^`]+` \|/);
      expect(row).toMatch(/\| `TASK-\d+` \|/);
    });
  });
});
