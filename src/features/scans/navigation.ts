const WORKSPACE_PATHS = Object.freeze({
  list: '/scans',
  create: '/scans/new',
  compare: '/scans/compare',
  timeline: '/scans/timeline',
});

const DEMO_WORKSPACE_PATHS = Object.freeze({
  list: '/demo/scans',
  create: '/demo/scans/new',
  compare: '/demo/scans/compare',
  timeline: '/demo/scans/timeline',
});

export function scanWorkspacePaths(demo: boolean) {
  return demo ? DEMO_WORKSPACE_PATHS : WORKSPACE_PATHS;
}
