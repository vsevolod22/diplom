import { expect, it } from 'vitest';
import { nextPairSearch, pairSearch } from '@/features/scans/comparison/model/pairSearch';

const committed = { a: 'scan-a', b: 'scan-b' };
const finding = 'CVE-2099-1004';
const reversed = { a: committed.b, b: committed.a };

it('serializes a, b, finding and mode in order with form URL encoding', () => {
  expect(pairSearch({ a: 'A +/', b: 'B&=' }, 'finding +#', true)).toBe(
    'a=A+%2B%2F&b=B%26%3D&finding=finding+%2B%23&mode=db',
  );
});

it('includes an empty side in the pair search without optional params', () => {
  expect(pairSearch({ a: committed.a, b: '' })).toBe('a=scan-a&b=');
});

it.each([
  [
    'keeps the finding when only B changes',
    { a: committed.a, b: 'scan-c' },
    'a=scan-a&b=scan-c&finding=CVE-2099-1004',
  ],
  ['drops the finding when A changes', { a: 'scan-c', b: committed.b }, 'a=scan-c&b=scan-b'],
  ['keeps reassessment only for an exact swap', reversed, 'a=scan-b&b=scan-a&mode=db'],
] as const)('%s', (_name, selection, search) => {
  expect(nextPairSearch(selection, committed, finding, true)).toBe(search);
});

it('does not enable reassessment when swapping without it', () => {
  expect(nextPairSearch(reversed, committed, finding, false)).toBe('a=scan-b&b=scan-a');
});

it('keeps the finding when completing a pair from a link without B', () => {
  expect(nextPairSearch(committed, { a: committed.a, b: '' }, finding, false)).toBe(
    'a=scan-a&b=scan-b&finding=CVE-2099-1004',
  );
});
