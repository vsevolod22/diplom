import { expect, it } from 'vitest';
import { deriveScanCreateSelection } from '@/features/scans/create/scanCreateSchema';

type SelectionInput = Parameters<typeof deriveScanCreateSelection>[0];

const imageReference = 'registry-1.docker.io/acme/widget:ReleaseCandidate';
const otherImage = 'registry-1.docker.io/acme/other:1';
const checkIdentity = 'secret,sbom';
const epoch = 7;
const localEligibility: NonNullable<SelectionInput['localEligibility']> = {
  imageReference,
  eligible: true,
  eligibility: 'public-hub-profile',
  reason: 'READY',
  allowedCheckSets: [['secret', 'sbom']],
};
const current: SelectionInput = {
  imageReference,
  checkIdentity,
  epoch,
  eligibilityBusy: false,
  localEligibility,
  restoredAttempt: true,
  recoveryApproval: JSON.stringify([epoch, imageReference, checkIdentity]),
};

it.each([
  [
    'new attempt without eligibility',
    { restoredAttempt: false, localEligibility: null, recoveryApproval: '' },
    false, true,
  ],
  ['restored attempt without approval', { recoveryApproval: '' }, true, false],
  ['restored attempt approved in a previous epoch', { epoch: epoch + 1 }, true, false],
  [
    'restored attempt approved for another image',
    { recoveryApproval: JSON.stringify([epoch, otherImage, checkIdentity]) },
    true, false,
  ],
  [
    'restored attempt approved for another check set',
    { recoveryApproval: JSON.stringify([epoch, imageReference, 'secret']) },
    true, false,
  ],
  ['current approval while eligibility is busy', { eligibilityBusy: true }, false, false],
  ['current approval without an eligibility result', { localEligibility: null }, false, false],
  [
    'current approval with eligibility for another image',
    { localEligibility: { ...localEligibility, imageReference: otherImage } },
    false, false,
  ],
  [
    'current approval after eligibility is revoked',
    { localEligibility: { ...localEligibility, eligible: false } },
    false, false,
  ],
  [
    'current approval without the exact allowed check set',
    { localEligibility: { ...localEligibility, allowedCheckSets: [['secret']] } },
    false, false,
  ],
  ['restored attempt with current approval and eligibility', {}, true, true],
] satisfies [string, Partial<SelectionInput>, boolean, boolean][])(
  '%s',
  (_name, overrides, expectedSelection, expectedRecovery) => {
    const { selectionEligible, recoveryEligible } = deriveScanCreateSelection({ ...current, ...overrides });
    expect({ selectionEligible, recoveryEligible }).toEqual({
      selectionEligible: expectedSelection,
      recoveryEligible: expectedRecovery,
    });
  },
);
