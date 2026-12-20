import { remotePreferencesSchema, type RemotePreferences, type ReportPreferences } from './reportPreferences';

export async function checkRemotePreferenceBaseline(
  subject: string | null,
  source: Pick<ReportPreferences, 'language' | 'autoSummary' | 'revision'>,
  signal: AbortSignal,
): Promise<'same' | 'changed' | 'unavailable' | { updated: RemotePreferences }> {
  try {
    // Verify the shared fields without publishing a new snapshot or touching any device grants.
    const response = await fetch('/api/v1/auth/report-preferences', {
      method: 'GET',
      credentials: 'same-origin',
      cache: 'no-store',
      redirect: 'error',
      signal,
    });

    if (response.status >= 500 || response.status === 429) {
      return 'unavailable';
    }

    if (response.status !== 200) {
      return 'changed';
    }

    const result = remotePreferencesSchema.safeParse(await response.json());

    if (!result.success || result.data.subject !== subject) {
      return 'changed';
    }

    const value = result.data;

    if (value.language !== source.language || value.autoSummary !== source.autoSummary) {
      return { updated: value };
    }

    return value.revision === source.revision ? 'same' : 'changed';
  } catch {
    return 'unavailable';
  }
}
