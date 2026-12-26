import { scanSession } from '@/shared/api/auth/scanSession';
import { checkRemotePreferenceBaseline } from '@/shared/api/preferences/reportPreferenceBaseline';
import {
  acceptUpdatedReportPreferences,
  readReportPreferencesSyncStatus,
  type ReportPreferences,
} from '@/shared/api/preferences/reportPreferences';
import { reportPreferencesCurrent, runReportMetadata } from '@/shared/api/scans/reportAutomation';

export async function checkTranslationPreference(preferences: ReportPreferences, signal: AbortSignal) {
  if (readReportPreferencesSyncStatus() !== 'ready') {
    return reportPreferencesCurrent(preferences, 'translation');
  }

  const owner = scanSession();
  const baseline = await checkRemotePreferenceBaseline(owner.subject, preferences, signal);

  if (signal.aborted || !reportPreferencesCurrent(preferences, 'translation')) {
    return false;
  }

  if (typeof baseline !== 'object') {
    return baseline === 'same';
  }

  if (baseline.updated.language === 'original') {
    acceptUpdatedReportPreferences(owner, preferences, baseline.updated);

    return false;
  }

  // Changing only automatic summaries does not revoke the translation grant.
  return baseline.updated.revision === preferences.revision;
}

export function readTranslationPreference(preferences: ReportPreferences, signal: AbortSignal) {
  const key = JSON.stringify([
    'translation-preferences',
    preferences.language,
    preferences.autoSummary,
    preferences.revision,
  ]);

  return runReportMetadata(key, signal, (sharedSignal) =>
    checkTranslationPreference(preferences, sharedSignal),
  );
}
