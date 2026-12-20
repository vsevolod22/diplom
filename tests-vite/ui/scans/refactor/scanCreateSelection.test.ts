import { QueryClient } from '@tanstack/react-query';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { submitScanCreate } from '@/features/scan-create/model/submitScanCreate';
import {
  deriveScanCreateSelection,
  type FormValues,
  type ImageEligibility,
} from '@/features/scan-create/scanCreateSchema';
import { scanSession, transitionScanSession } from '@/shared/api/auth/scanSession';
import { unavailableScanTransport } from '@/shared/api/scans/fixtureScanTransport';
import { ScanHttpError } from '@/shared/api/scans/httpScanTransport';
import { readPendingCreateIntent, rememberPendingCreateIntent } from '@/shared/api/scans/pendingCreateIntent';

vi.mock('sonner', () => ({ toast: { error: vi.fn(), dismiss: vi.fn() } }));

type Submission = Parameters<typeof submitScanCreate>[2];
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
      getValues: ((field: keyof FormValues) => values[field]) as Submission['form']['getValues'],
    },
    eligibility: {
      requestFresh,
      consumeReadyPreview: vi.fn(() => true),
      publishPreview: vi.fn(),
      recordPreflightFailure: vi.fn(),
      eligibilityBusy: false,
      eligibilityAccessError: null,
      eligibilityWaiting: false,
      recordAccessDenial: vi.fn(),
      blockAutomaticRegistryRetry: vi.fn(),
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
      setCreateRefusal: vi.fn(),
    },
    navigate: vi.fn(),
  };

  return { context, requestFresh, create };
}

it.each([
  [
    'in an old session',
    (context) => {
      const live = context.live!;
      live.scope = ['live-scans', live.scope[1] - 1, live.scope[2]];
    },
  ],
  [
    'while the preview is busy',
    (context) => {
      context.eligibility.eligibilityBusy = true;
    },
  ],
  [
    'without a preflight client',
    (context) => {
      context.eligibility.requestFresh = null;
    },
  ],
  [
    'while eligibility is limited',
    (context) => {
      context.eligibility.eligibilityWaiting = true;
    },
  ],
] satisfies [string, (context: Submission) => void][])(
  'does not read or replay %s',
  async (_name, update) => {
    const { context, requestFresh, create } = setup();
    update(context);
    await submitScanCreate(values, 'launch', context);
    expect(requestFresh).not.toHaveBeenCalled();
    expect(create).not.toHaveBeenCalled();
    expect(readPendingCreateIntent(scanSession())).toEqual(original);
  },
);

it.each([
  ['approval for another image', { imageReference: otherImage }],
  ['approval for another subset', { allowedCheckSets: [['secret']] }],
  ['eligibility revoked', { eligible: false, reason: 'SCANNER_UNAVAILABLE' }],
] satisfies [string, Partial<ImageEligibility>][])('does not replay after %s', async (_name, result) => {
  const { context, requestFresh, create } = setup();
  requestFresh.mockResolvedValue({ ...allowed, ...result });
  await submitScanCreate(values, 'launch', context);
  expect(requestFresh).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
  expect(readPendingCreateIntent(scanSession())).toEqual(original);
});

it('rechecks without consuming an uncertain launch or replaying it with previous consent', async () => {
  const { context, requestFresh, create } = setup();
  await submitScanCreate(values, 'recheck', context);
  expect(requestFresh).toHaveBeenCalledOnce();
  expect(context.eligibility.publishPreview).toHaveBeenCalledWith(allowed, original.checks, true);
  expect(create).not.toHaveBeenCalled();
  expect(readPendingCreateIntent(scanSession())).toEqual(original);
});

it('keeps the first unknown result and clears consent when validation rejects only its retry', async () => {
  const { context, create } = setup();
  create.mockRejectedValueOnce(new ScanHttpError(400, 'INVALID_SCAN_REQUEST'));
  await submitScanCreate(values, 'launch', context);
  expect(create).toHaveBeenCalledOnce();
  expect(readPendingCreateIntent(scanSession())).toEqual(original);
});

it('retains the first uncertain key when a retry is limited and later refusals fill the cache', async () => {
  const { context, create } = setup();
  create.mockRejectedValueOnce(new ScanHttpError(429, 'SCAN_CAPACITY', 60));
  await submitScanCreate(values, 'launch', context);
  const session = scanSession();
  for (let index = 0; index < 10; index++) {
    expect(
      rememberPendingCreateIntent(session, {
        ...original,
        target: `${otherImage}${index}`,
        key: `refused-${index}`,
        refusal: { reason: 'unavailable' },
      }),
    ).toBe(true);
  }
  expect(readPendingCreateIntent(session)).toMatchObject({
    key: original.key,
    refusal: { reason: 'capacity', priorUnknown: true },
  });
});

it('holds the original request until a fresh exact preflight and prevents a concurrent duplicate', async () => {
  const { context, requestFresh, create } = setup();
  let approve!: (result: ImageEligibility) => void;
  requestFresh.mockReturnValue(
    new Promise((resolve) => {
      approve = resolve;
    }),
  );
  const pending = submitScanCreate(values, 'launch', context);
  await submitScanCreate(values, 'launch', context);
  expect(requestFresh).toHaveBeenCalledOnce();
  expect(create).not.toHaveBeenCalled();
  approve(allowed);
  await pending;
  expect(create).toHaveBeenCalledExactlyOnceWith({
    imageReference,
    checks: values.checks,
    scope: 'image',
    idempotencyKey: original.key,
  });
  expect(readPendingCreateIntent(scanSession())).toBeNull();
});

it('does not apply authorization for a stale selection after preflight', async () => {
  const { context, requestFresh, create } = setup();
  requestFresh.mockImplementation(async () => {
    context.submission.refs.submissionVersion.current++;

    return allowed;
  });
  await submitScanCreate(values, 'launch', context);
  expect(create).not.toHaveBeenCalled();
  expect(readPendingCreateIntent(scanSession())).toEqual(original);
});

it('shows restricted check sets only for the matching qualified image', () => {
  const qualified = { ...allowed, eligibility: 'qualified-exact-profile' } as const;
  expect(deriveScanCreateSelection({ localEligibility: qualified, imageReference })).toEqual({
    localSelected: true,
    localCheckSets: [['secret', 'sbom']],
  });
  expect(deriveScanCreateSelection({ localEligibility: qualified, imageReference: otherImage })).toEqual({
    localSelected: false,
    localCheckSets: [],
  });
  expect(deriveScanCreateSelection({ localEligibility: null, imageReference })).toEqual({
    localSelected: false,
    localCheckSets: [],
  });
});
