// @vitest-environment node

import { expect, it } from 'vitest';
import { scanWorkspacePaths } from '@/features/scans/navigation';

it.each([
  {
    demo: false,
    expected: {
      list: '/scans',
      create: '/scans/new',
      compare: '/scans/compare',
      timeline: '/scans/timeline',
    },
  },
  {
    demo: true,
    expected: {
      list: '/demo/scans',
      create: '/demo/scans/new',
      compare: '/demo/scans/compare',
      timeline: '/demo/scans/timeline',
    },
  },
])('returns the static workspace paths for demo=$demo', ({ demo, expected }) => {
  expect(scanWorkspacePaths(demo)).toStrictEqual(expected);
});
