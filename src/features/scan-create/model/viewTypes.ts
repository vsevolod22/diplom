import type { ChangeEventHandler, FormEventHandler, KeyboardEventHandler, RefObject } from 'react';
import type { FieldErrors, UseFormRegisterReturn } from 'react-hook-form';
import type { ScanWait } from '@/shared/api/scans/eligibilityClient';
import type { FormValues, ImageEligibility, ImageSuggestion } from '../scanCreateSchema';

export type ScanImageDiscoveryProps = {
  demo: boolean;
  busy: boolean;
  repository: string | null;
  search: string;
  tagFilter: string;
  pickerInput: RefObject<HTMLInputElement | null>;
  suggestions: ImageSuggestion[];
  repositories: string[];
  imageReference: string;

  searchState: 'idle' | 'loading' | 'ready' | 'error' | 'expired';
  pageState: 'more-available' | 'terminal' | 'quota-exhausted' | null;
  nextCursor: string | null;
  retainedResults: boolean;
  changeDiscovery: (repository: string | null, query: string, navigateStep?: boolean) => void;
  selectTarget: (target: ImageSuggestion) => void;
  onMore: () => void;
  onRestart: () => void;
};

export type ScanCreateViewProps = ScanImageDiscoveryProps & {
  live: boolean;
  restoredAttempt: boolean;
  errors: FieldErrors<FormValues>;
  manualReference: UseFormRegisterReturn<'imageReference'>;
  checkRegistrations: Record<FormValues['checks'][number], UseFormRegisterReturn<'checks'>> | null;
  localSelected: boolean;
  localCheckSets: ImageEligibility['allowedCheckSets'];
  canonicalSelected: FormValues['checks'];
  checks: FormValues['checks'];
  eligibilityAccessError: 401 | 403 | null;
  eligibilityBusy: boolean;
  eligibilityPending: boolean;
  submissionPhase: 'rechecking' | 'launching' | null;
  admissionWaiting: boolean;
  eligibilityWaiting: boolean;
  recoveryEligible: boolean;
  selectionEligible: boolean | undefined;
  localEligibility: ImageEligibility | null;
  eligibilityError: string;
  confirmed: boolean;
  wait: ScanWait | null;
  waitLabel: string;
  waitSeconds: number;
  samePendingAttempt: boolean;
  error: string;
  onSubmit: FormEventHandler<HTMLFormElement>;
  normalizeManualReference: (showError: boolean) => void;
  onManualKeyDown: KeyboardEventHandler<HTMLInputElement>;
  onCheckSetChange: (checks: FormValues['checks']) => void;
  onConsentChange: ChangeEventHandler<HTMLInputElement>;
  onRefreshEligibility: () => void;
};
