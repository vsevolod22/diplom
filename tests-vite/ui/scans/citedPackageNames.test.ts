import { expect, it } from 'vitest';
import { clarifyCitedPackageNames } from '@/features/scans/citedPackageNames';
import { publicSafeFinding } from '@/shared/api/scans/llmFindingContract';

function packageFinding(packageName: string) {
  return publicSafeFinding.parse({
    findingId: 'vuln-' + 'a'.repeat(64),
    check: 'vuln',
    cveId: 'CVE-2026-1234',
    identifierKind: 'cve',
    ecosystem: 'deb',
    severity: 'HIGH',
    severitySources: ['debian'],
    provenanceRef: 'target-' + 'b'.repeat(64),
    fixedVersionReported: false,
    advisoryState: 'unknown',
    packageName,
    installedVersion: '1.2.3-1',
    fixedVersion: null,
  });
}

it('keeps aliases intact when evidence is missing or multiple package names are plausible', () => {
  const text = 'Проверьте пэрл и злиб.';
  expect(clarifyCitedPackageNames(text, [undefined])).toBe(text);
  expect(clarifyCitedPackageNames(text, [packageFinding('perl'), packageFinding('perl-base')])).toBe(text);
  const zlib = packageFinding('zlib1g');
  expect(clarifyCitedPackageNames(text, [zlib, zlib])).toBe('Проверьте пэрл и zlib1g.');
});

it('does not rewrite paths, longer tokens or fenced code', () => {
  const zlib = packageFinding('zlib');
  const text = 'Злиб: /путь/злиб, злиб_имя, злиб.so и близкий пакет.';
  expect(clarifyCitedPackageNames(text, [zlib])).toBe('zlib: /путь/злиб, злиб_имя, злиб.so и близкий пакет.');
  const fence = '```\nзлиб\n```';
  expect(clarifyCitedPackageNames(fence, [zlib])).toBe(fence);
});
