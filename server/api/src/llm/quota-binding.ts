import { createHash } from 'node:crypto';
import { quotaUnavailable } from './quota-policy.js';

// Free, paid and translation attempts bind to the same owner, report and request.
export type QuotaBindings = {
  subject: string;
  scanId: string;
  reportVersion: string;
  policyVersion: string;
  requestHash: string;
};

export function validateBinding(binding: QuotaBindings) {
  if (
    !binding.subject ||
    binding.subject.length > 200 ||
    !binding.scanId ||
    binding.scanId.length > 200 ||
    ![binding.reportVersion, binding.policyVersion, binding.requestHash].every((v) =>
      /^[a-f0-9]{64}$/.test(v),
    )
  ) {
    throw quotaUnavailable();
  }
}

export const quotaHash = (value: string) => createHash('sha256').update(value).digest('hex');
export const userKey = (subject: string) => quotaHash(subject);
export const scanKey = (subject: string, scanId: string) => quotaHash(JSON.stringify([subject, scanId]));

// Column order matches the predicates used by the ledger for an existing attempt.
export function bindingValues(binding: QuotaBindings) {
  return [
    userKey(binding.subject),
    scanKey(binding.subject, binding.scanId),
    binding.reportVersion,
    binding.policyVersion,
    binding.requestHash,
  ] as const;
}
