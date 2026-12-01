import type { ReportPreferences } from './reportPreferences';

export async function matchesRemotePreferenceBaseline(
  subject: string | null,
  source: Pick<ReportPreferences, 'language' | 'autoSummary' | 'revision'>,
  signal: AbortSignal,
) {
  try {
    // Verify the shared fields without publishing a new snapshot or touching any device grants.
    const response = await fetch('/api/v1/auth/report-preferences', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal,
    });
    if (response.status !== 200) return false;
    const value: unknown = await response.json();
    return (
      value !== null && typeof value === 'object' && Object.keys(value).length === 4 &&
      'subject' in value && value.subject === subject &&
      'language' in value && value.language === source.language &&
      'autoSummary' in value && value.autoSummary === source.autoSummary &&
      'revision' in value && value.revision === source.revision
    );
  } catch {
    return false;
  }
}
