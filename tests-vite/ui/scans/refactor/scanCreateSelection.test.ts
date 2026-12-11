import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { submitScanCreate } from '@/features/scan-create/model/submitScanCreate';
import { deriveScanCreateSelection, type FormValues, type ImageEligibility } from '@/features/scan-create/scanCreateSchema';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { readPendingCreateIntent, rememberPendingCreateIntent } from '@/shared/api/scans/pendingCreateIntent';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), dismiss: vi.fn() } }));

type Submission = Parameters<typeof submitScanCreate>[1];
const imageReference = 'registry-1.docker.io/acme/widget:ReleaseCandidate';
const otherImage = 'registry-1.docker.io/acme/other:1';
const values: FormValues = { imageReference, checks: ['secret', 'sbom'] };
const allowed: ImageEligibility = {
  imageReference,
  eligible: true,
  eligibility: 'public-hub-profile',
  reason: 'READY',
  allowedCheckSets: [['secret', 'sbom']],
};
const original = { target: imageReference, checks: 'secret,sbom', key: 'original-uncertain-request' };
const client = new QueryClient();

beforeEach(() => {
  transitionScanSession('selection-owner', client, true);
  expect(rememberPendingCreateIntent(scanSession(), original)).toBe(true);
});
afterEach(() => {
  transitionScanSession(null, client, true);
  client.clear();
});

function setup() {
  const { subject, generation } = scanSession();
  const requestFresh = vi.fn(async () => allowed);
  const create = vi.fn(async () => ({ scanId: 'selection-report' }));
  const context: Submission = {
    demo: false,
    live: {
      scope: ['live-scans', generation, subject!],
      transport: { ...unavailableScanTransport, create },
    },
    form: {
      confirmed: true,
      getValues: ((field: keyof FormValues) => values[field]) as Submission['form']['getValues'],
      clearConfirmation: vi.fn(),
    },
    eligibility: {
      requestFresh,
      consumeReadyPreview: vi.fn(() => true),
      eligibilityBusy: false,
      eligibilityAccessError: null,
      eligibilityWaiting: false,
      recordAccessDenial: vi.fn(),
    },
    submission: {
      busy: false,
      admissionWaiting: false,
      refs: {
        submitting: { current: false },
        attempt: { current: null },
        submissionVersion: { current: 0 },
      },
      setSubmissionPhase: vi.fn(),
      setAdmissionWait: vi.fn(),
    },
    navigate: vi.fn(),
  };
  return { context, requestFresh, create };
}

it.each([
  ['without fresh consent', (context) => { context.form.confirmed = false; }],
  ['in an old session', (context) => {
    const live = context.live!;
    live.scope = ['live-scans', live.scope[1] - 1, live.scope[2]];
  }],
  ['while the preview is busy', (context) => { context.eligibility.eligibilityBusy = true; }],
  ['without a preflight client', (context) => { context.eligibility.requestFresh = null; }],
  ['while eligibility is limited', (context) => { context.eligibility.eligibilityWaiting = true; }],
] satisfies [string, (context: Submission) => void][])('does not read or replay %s', async (_name, update) => {
  const { context, requestFresh, create } = setup();
  update(context);
  await submitScanCreate(values, context);
  expect(requestFresh).not.toHaveBeenCalled();
  expect(create).not.toHaveBeenCalled();
  expect(readPendingCreateIntent(scanSession())).toEqual(original);
});

it.each([
  ['approval for another image', { imageReference: otherImage }],
  ['approval for another subset', { allowedCheckSets: [['secret']] }],
  ['eligibility revoked', { eligible: false, reason: 'SCANNER_UNAVAILABLE' }],
] satisfies [string, Partial<ImageEligibility>][])('does not replay after %s', async (_name, result) => {
  const { context, requestFresh, create } = setup();
  requestFresh.mockResolvedValue({ ...allowed, ...result });
  await submitScanCreate(values, context);
  expect(requestFresh).toHaveBeenCalledOnce();
  expect(context.form.clearConfirmation).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
  expect(readPendingCreateIntent(scanSession())).toEqual(original);
});

it('holds the original request until a fresh exact preflight and prevents a concurrent duplicate', async () => {
  const { context, requestFresh, create } = setup();
  let approve!: (result: ImageEligibility) => void;
  requestFresh.mockReturnValue(new Promise((resolve) => { approve = resolve; }));
  const pending = submitScanCreate(values, context);
  await submitScanCreate(values, context);
  expect(requestFresh).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
  approve(allowed);
  await pending;
  expect(create).toHaveBeenCalledExactlyOnceWith({
    imageReference, checks: values.checks, scope: 'image', idempotencyKey: original.key,
  });
  expect(readPendingCreateIntent(scanSession())).toBeNull();
});

it('does not apply authorization for a stale selection after preflight', async () => {
  const { context, requestFresh, create } = setup();
  requestFresh.mockImplementation(async () => {
    context.submission.refs.submissionVersion.current++;
    return allowed;
  });
  await submitScanCreate(values, context);
  expect(create).not.toHaveBeenCalled();
  expect(readPendingCreateIntent(scanSession())).toEqual(original);
});

it('shows restricted check sets only for the matching qualified image', () => {
  const qualified = { ...allowed, eligibility: 'qualified-exact-profile' } as const;
  expect(deriveScanCreateSelection({ localEligibility: qualified, imageReference }))
    .toEqual({ localSelected: true, localCheckSets: [['secret', 'sbom']] });
  expect(deriveScanCreateSelection({ localEligibility: qualified, imageReference: otherImage }))
    .toEqual({ localSelected: false, localCheckSets: [] });
  expect(deriveScanCreateSelection({ localEligibility: null, imageReference }))
    .toEqual({ localSelected: false, localCheckSets: [] });
});
