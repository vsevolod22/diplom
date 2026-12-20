import { describe, expect, it } from 'vitest';
import {
  MAX_RELEASE_INPUT_LENGTH,
  MAX_RELEASE_LINES,
  parseReleaseImages,
} from '@/features/release-verification/images';
import { matchReleaseImages } from '@/features/release-verification/releaseImageVerification';
import type { ScanSummary } from '@/shared/api/scans/scanTransport';

const repository = 'registry-1.docker.io/demo/worker';
const digest = `sha256:${'a'.repeat(64)}`;
const otherDigest = `sha256:${'a'.repeat(63)}b`;
const image = `${repository}@${digest}`;
const input = `${image} linux/amd64`;

function row(overrides: Partial<ScanSummary> = {}): ScanSummary {
  return {
    scanId: 'report',
    state: 'completed',
    digest,
    platform: 'linux/amd64',
    targetLabel: image,
    ...overrides,
  };
}

function match(text: string, scans: ScanSummary[]) {
  const parsed = parseReleaseImages(text);

  if (parsed.kind !== 'lines') {
    throw new Error(`Unexpected input: ${parsed.kind}`);
  }

  return matchReleaseImages(parsed.lines, scans);
}

describe('release image input', () => {
  it('keeps original line numbers and accepts CRLF, blank lines, whitespace and platform variants', () => {
    expect(parseReleaseImages(`  \r\n  ${image}\tlinux/arm/v7  \r\n${input}\r\n`)).toEqual({
      kind: 'lines',
      lines: [
        { kind: 'valid', line: 2, text: `${image}\tlinux/arm/v7`, image, platform: 'linux/arm/v7' },
        { kind: 'valid', line: 3, text: input, image, platform: 'linux/amd64' },
      ],
    });
  });

  it('rejects oversized batches instead of evaluating a valid prefix', () => {
    expect(parseReleaseImages(' \t\n')).toEqual({ kind: 'empty' });
    expect(parseReleaseImages(Array(MAX_RELEASE_LINES).fill(input).join('\n')).kind).toBe('lines');
    expect(
      parseReleaseImages(
        Array(MAX_RELEASE_LINES + 1)
          .fill(input)
          .join('\n'),
      ),
    ).toEqual({ kind: 'too-many-lines' });
    expect(parseReleaseImages(input.padEnd(MAX_RELEASE_INPUT_LENGTH, ' ')).kind).toBe('lines');
    expect(parseReleaseImages(input.padEnd(MAX_RELEASE_INPUT_LENGTH + 1, ' '))).toEqual({ kind: 'too-long' });
  });

  it.each([
    [input.replace(digest, 'sha256:abc'), 'image'],
    [input.replace(digest, digest.toUpperCase()), 'image'],
    [`${repository}:stable linux/amd64`, 'image'],
    [`${repository}:stable@${digest} linux/amd64`, 'image'],
    [input.replace('registry-1.docker.io', 'docker.io'), 'image'],
    [input.replace('registry-1.docker.io', 'registry.example'), 'image'],
    [input.replace('linux/amd64', 'amd64'), 'platform'],
    [input.replace('linux/amd64', 'linux/arm/v7/extra'), 'platform'],
    [input.replace('linux/amd64', `linux/${'a'.repeat(80)}`), 'platform'],
    [image, 'format'],
    [`${input} extra`, 'format'],
  ])('rejects invalid line %s (%s)', (text, reason) => {
    expect(match(text, [row()])).toEqual([{ kind: 'invalid', line: 1, text, reason }]);
  });
});

describe('release image matching', () => {
  it('prefers an exact platform and uses the first matching report in visible list order', () => {
    expect(
      match(input, [
        row({ platform: 'linux/arm64' }),
        row({ scanId: 'newest-exact', state: 'partial' }),
        row({ scanId: 'older-exact' }),
      ]),
    ).toMatchObject([{ kind: 'exact', scanId: 'newest-exact', state: 'partial' }]);
  });

  it('identifies other platforms only for the exact repository and full digest, without folding variants', () => {
    expect(
      match(`${image} linux/arm64`, [
        row({ scanId: 'v8', platform: 'linux/arm64/v8' }),
        row({ scanId: 'same-v8', platform: 'linux/arm64/v8' }),
        row({ scanId: 'amd' }),
        row({
          scanId: 'other-repo',
          targetLabel: `registry-1.docker.io/demo/other@${digest}`,
          platform: 'linux/arm64',
        }),
        row({
          scanId: 'other-digest',
          targetLabel: `${repository}@${otherDigest}`,
          digest: otherDigest,
          platform: 'linux/arm64',
        }),
      ]),
    ).toMatchObject([{ kind: 'other-platform', platforms: ['linux/amd64', 'linux/arm64/v8'] }]);
  });

  it.each(['completed', 'partial', 'failed', 'cancelled'] as const)(
    'treats %s as a saved report, not a quality verdict',
    (state) => {
      expect(match(input, [row({ state })])).toMatchObject([{ kind: 'exact', scanId: 'report', state }]);
    },
  );

  it.each<Partial<ScanSummary>>([
    { state: 'queued' },
    { state: 'running' },
    { state: 'cancelling' },
    { digest: undefined },
    { digest: 'sha256:aaa' },
    { digest: otherDigest },
    { platform: undefined },
    { platform: 'amd64' },
    { targetLabel: repository },
    { targetLabel: `${repository}:stable` },
    { targetLabel: `${repository}@sha256:aaa` },
    { targetLabel: `registry-1.docker.io/demo/other@${digest}` },
    { targetLabel: `${repository}@${otherDigest}`, digest: otherDigest },
  ])('ignores an active or unprovable row: %j', (overrides) => {
    expect(match(input, [row(overrides)])).toMatchObject([{ kind: 'missing' }]);
    expect(match(`${image} linux/arm64`, [row(overrides)])).toMatchObject([{ kind: 'missing' }]);
  });
});
