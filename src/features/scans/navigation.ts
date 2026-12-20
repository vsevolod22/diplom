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

export const scanHistoryTabPaths = {
  history: WORKSPACE_PATHS.list,
  'image-tools': `${WORKSPACE_PATHS.list}?view=image-tools`,
  'compare-images': WORKSPACE_PATHS.compare,
  'compare-github': '/scans/github/compare',
  timeline: WORKSPACE_PATHS.timeline,
} as const;

export type ScanHistoryTab = keyof typeof scanHistoryTabPaths;

export function readScanHistoryTab(pathname: string, search = ''): ScanHistoryTab | null {
  let path: string;
  try {
    path = decodeURI(pathname).replace(/\/+$/, '').toLowerCase();
  } catch {
    return null;
  }

  if (path === WORKSPACE_PATHS.list) {
    return new URLSearchParams(search).get('view') === 'image-tools' ? 'image-tools' : 'history';
  }

  if (path === WORKSPACE_PATHS.compare) {
    return 'compare-images';
  }

  if (path === scanHistoryTabPaths['compare-github']) {
    return 'compare-github';
  }

  if (path === WORKSPACE_PATHS.timeline) {
    return 'timeline';
  }

  return null;
}
