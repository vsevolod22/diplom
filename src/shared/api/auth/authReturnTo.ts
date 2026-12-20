const SCAN_DETAIL_PATH =
  /^\/scans\/[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const GITHUB_SCAN_ID = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}';
const GITHUB_SCAN_DETAIL_PATH = new RegExp(`^/scans/github/${GITHUB_SCAN_ID}$`);
const ARCHIVE_PATH = new RegExp(`^/scans/archive(?:/${GITHUB_SCAN_ID})?$`);
const BASELINE = `baseline=${GITHUB_SCAN_ID}`;
const CANDIDATE = `candidate=${GITHUB_SCAN_ID}`;
const GITHUB_COMPARE_RETURN_TO = new RegExp(
  `^/scans/github/compare\\?(?:${BASELINE}(?:&${CANDIDATE})?|${CANDIDATE}(?:&${BASELINE})?)$`,
);

export function safeAuthReturnTo(value: unknown): string {
  if (typeof value !== 'string') {
    return '/account';
  }

  if (
    value === '/account' ||
    value === '/scans' ||
    value === '/scans/new' ||
    value === '/scans/compare' ||
    value === '/scans/timeline'
  ) {
    return value;
  }

  if ((value.length === 43 && SCAN_DETAIL_PATH.test(value)) || ARCHIVE_PATH.exec(value)?.[0] === value) {
    return value;
  }

  if (import.meta.env.VITE_GITHUB_SCAN_ENABLED !== 'true') {
    return '/account';
  }

  if (value === '/scans/github' || value === '/scans/github/compare') {
    return value;
  }

  if (value.length === 50 && GITHUB_SCAN_DETAIL_PATH.test(value)) {
    return value;
  }

  // Match only the fixed raw queries for these two views, without decoding or normalizing.
  if (value === '/scans?view=image-tools' || GITHUB_COMPARE_RETURN_TO.exec(value)?.[0] === value) {
    return value;
  }

  return '/account';
}
