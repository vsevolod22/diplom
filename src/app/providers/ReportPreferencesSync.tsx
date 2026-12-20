import { useLayoutEffect } from 'react';
import { useMatch } from 'react-router-dom';
import { startReportPreferencesSync } from '@/shared/api/preferences/reportPreferences';

export function ReportPreferencesSync() {
  const account = useMatch('/account');
  const scanId = useMatch('/scans/:scanId')?.params.scanId;
  const needed = Boolean(account || (scanId && scanId.toLowerCase() !== 'new'));
  useLayoutEffect(() => (needed ? startReportPreferencesSync() : undefined), [needed]);

  return null;
}
