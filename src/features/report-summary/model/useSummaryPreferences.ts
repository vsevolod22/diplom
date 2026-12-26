import { useEffect, useRef, useState } from 'react';
import { scanSession, scanSessionKey } from '@/shared/api/auth/scanSession';
import {
  moduleApiSummaryConsentSchema,
  openAiSummaryConsentSchema,
  persistReportPreferences,
  readReportPreferences,
  saveReportPreferences,
  useReportPreferences,
  useReportPreferencesSyncStatus,
  type ReportPreferences,
  type ReportPreferencesInput,
} from '@/shared/api/preferences/reportPreferences';
import { allowAutomationDisclosure, reportPreferencesCurrent } from '@/shared/api/scans/reportAutomation';
import type { SummaryContext } from '@/shared/api/scans/llmSummaryClient';
import type { ScanStatus } from '@/shared/api/scans/scanTransport';

type PreferenceSnapshot = { scope: string; preferences: ReportPreferences };

function optInInput(
  { language }: ReportPreferences,
  { enabled, policyVersion, disclosure }: SummaryContext,
): ReportPreferencesInput | null {
  if (!enabled || !policyVersion) {
    return null;
  }

  const grant = { version: 1, policyVersion, disclosure };
  const input = { language, autoSummary: true };

  if (disclosure?.provider === 'OpenAI') {
    const paid = openAiSummaryConsentSchema.safeParse(grant);

    return paid.success ? { ...input, openAiSummaryConsent: paid.data } : null;
  }

  if (disclosure?.provider === 'ModuleAPI') {
    const moduleApi = moduleApiSummaryConsentSchema.safeParse(grant);

    return moduleApi.success ? { ...input, moduleApiSummaryConsent: moduleApi.data } : null;
  }

  return allowAutomationDisclosure(disclosure, 'summary') ? input : null;
}

// The parent survives preference changes. The request scope below it does not.
export function useSummaryPreferences(session: string, status: ScanStatus) {
  const preferences = useReportPreferences();
  const syncStatus = useReportPreferencesSyncStatus();
  const optInAvailable = syncStatus === 'ready' || syncStatus === 'standalone';
  const owner = scanSession();
  const scope = JSON.stringify([session, status]);
  // Only the first successful load or an explicit opt-in can start automation.
  // Retrying a failed read and syncing another tab's settings are passive.
  const [readOnlyScope, setReadOnlyScope] = useState<string | null>(null);
  useEffect(() => {
    if (syncStatus === 'ready' || syncStatus === 'error') {
      setReadOnlyScope(scope);
    }
  }, [scope, syncStatus]);

  // A save can remount SummaryScope before the write settles and remove the focused opt-in button.
  const [saveOutcome, setSaveOutcome] = useState<(PreferenceSnapshot & { failed: boolean }) | null>(null);
  const optInFocus = useRef<PreferenceSnapshot | null>(null);
  function takeOptInFocus() {
    const intent = optInFocus.current;
    optInFocus.current = null;

    return intent?.scope === scope && intent.preferences === preferences;
  }

  async function enableAutomation(context: SummaryContext, focused: boolean) {
    if (!optInAvailable || !reportPreferencesCurrent(preferences)) {
      return;
    }

    const input = optInInput(preferences, context);

    if (!input) {
      return;
    }

    setReadOnlyScope(null);
    const saved =
      syncStatus === 'standalone'
        ? saveReportPreferences(input, owner)
        : await persistReportPreferences(input, owner);

    if (scanSessionKey() !== session) {
      return;
    }

    const settled = readReportPreferences();
    optInFocus.current = saved && focused ? { scope, preferences: settled } : null;
    setSaveOutcome({ scope, preferences: settled, failed: !saved });
  }

  return {
    preferences,
    enableAutomation,
    takeOptInFocus,
    optInAvailable,
    preferencesFailed: syncStatus === 'error',
    readOnlyLookup: readOnlyScope === scope,
    optInFailed:
      saveOutcome?.scope === scope && saveOutcome.preferences === preferences && saveOutcome.failed,
  };
}
