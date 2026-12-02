import { expect, it } from 'vitest';
import { readCompareLocation } from '@/pages/scans/compare/readCompareLocation';

const demoA = 'compare-demo-a';
const demoB = 'compare-demo-b';
const liveId = 'ABCDEF01-1234-8ABC-BDEF-0123456789AB';
const finding = 'CVE-2099-1004';

it.each([
  {
    name: 'ignores unrelated parameters even when repeated',
    search: 'extra=1&extra=2',
    demo: true,
    expected: {
      committed: { a: '', b: '' },
      findingId: undefined,
      reassessment: false,
      valid: false,
      awaitingFollowup: false,
      invalidLink: false,
    },
  },
  {
    name: 'preserves A/B roles independent of query order and does not normalize the finding',
    search: `b=${demoA}&finding=+${finding}%2B&a=${demoB}&mode=db&extra=1`,
    demo: true,
    expected: {
      committed: { a: demoB, b: demoA },
      findingId: ` ${finding}+`,
      reassessment: true,
      valid: true,
      awaitingFollowup: false,
      invalidLink: false,
    },
  },
  {
    name: 'preserves uppercase live UUIDs and accepts the same ID on both sides',
    search: `a=${liveId}&b=${liveId}`,
    demo: false,
    expected: {
      committed: { a: liveId, b: liveId },
      findingId: undefined,
      reassessment: false,
      valid: true,
      awaitingFollowup: false,
      invalidLink: false,
    },
  },
  {
    name: 'rejects a demo A in live mode and drops its finding without discarding live B',
    search: `a=${demoA}&b=${liveId}&finding=${finding}`,
    demo: false,
    expected: {
      committed: { a: '', b: liveId },
      findingId: undefined,
      reassessment: false,
      valid: false,
      awaitingFollowup: false,
      invalidLink: true,
    },
  },
  {
    name: 'rejects a live UUID in demo mode and rejects a finding with a control character',
    search: `a=${demoA}&b=${liveId}&finding=${finding}%00`,
    demo: true,
    expected: {
      committed: { a: demoA, b: '' },
      findingId: undefined,
      reassessment: false,
      valid: false,
      awaitingFollowup: false,
      invalidLink: true,
    },
  },
  {
    name: 'awaits followup when B is absent and a valid finding refers to A',
    search: `a=${demoA}&finding=${finding}`,
    demo: true,
    expected: {
      committed: { a: demoA, b: '' },
      findingId: finding,
      reassessment: false,
      valid: false,
      awaitingFollowup: true,
      invalidLink: false,
    },
  },
  {
    name: 'marks the same followup link invalid when B is present but empty',
    search: `a=${demoA}&finding=${finding}&b=`,
    demo: true,
    expected: {
      committed: { a: demoA, b: '' },
      findingId: finding,
      reassessment: false,
      valid: false,
      awaitingFollowup: false,
      invalidLink: true,
    },
  },
  {
    name: 'keeps reassessment without B but does not await followup',
    search: `a=${demoA}&finding=${finding}&mode=db`,
    demo: true,
    expected: {
      committed: { a: demoA, b: '' },
      findingId: finding,
      reassessment: true,
      valid: false,
      awaitingFollowup: false,
      invalidLink: true,
    },
  },
  {
    name: 'rejects repeated A and B whether their values match or differ',
    search: `a=${demoA}&a=${demoA}&b=${demoB}&b=${demoA}`,
    demo: true,
    expected: {
      committed: { a: '', b: '' },
      findingId: undefined,
      reassessment: false,
      valid: false,
      awaitingFollowup: false,
      invalidLink: true,
    },
  },
  {
    name: 'ignores repeated finding and mode without invalidating a complete pair',
    search: `a=${demoA}&b=${demoB}&finding=${finding}&finding=${finding}&mode=db&mode=db`,
    demo: true,
    expected: {
      committed: { a: demoA, b: demoB },
      findingId: undefined,
      reassessment: false,
      valid: true,
      awaitingFollowup: false,
      invalidLink: false,
    },
  },
])('$name', ({ search, demo, expected }) => {
  const params = new URLSearchParams(search);
  const original = params.toString();

  expect(readCompareLocation(params, demo)).toStrictEqual(expected);
  expect(params.toString()).toBe(original);
});
