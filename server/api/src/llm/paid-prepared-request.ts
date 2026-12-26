import { createHash } from 'node:crypto';
import type { OpenAiOperation } from './openai-response-contract.js';
import type { TokenReserve } from './paid-token-usage.js';
import type { ReportContext } from './report-contract.js';

export type PaidPreparedRequest = Readonly<{
  operation: OpenAiOperation;
  body: string;
  hash: string;
  policyVersion: string;
  reserve: TokenReserve;
}>;

// Keep a private registry per provider. The serialized body can be identical
// across attempts; only the original object and policy grant access to the report.
export function createPreparedRegistry<P extends { requestBytes: number; version: string }>(
  checkPolicy: (policy: P) => void,
  reserveTokens: (input: number, policy: P) => TokenReserve,
  fail: () => never,
) {
  const prepared = new WeakMap<PaidPreparedRequest, { policy: P; report: ReportContext }>();

  function registerRequest(
    operation: OpenAiOperation,
    body: string,
    policy: P,
    report: ReportContext,
  ): PaidPreparedRequest {
    const bytes = Buffer.byteLength(body);

    if (bytes > policy.requestBytes) {
      return fail();
    }

    // The reserve includes framing; the hash covers only the serialized body.
    const reserve = reserveTokens(bytes + 1024, policy);
    const request = Object.freeze({
      operation,
      body,
      hash: createHash('sha256').update(body).digest('hex'),
      policyVersion: policy.version,
      reserve,
    });
    prepared.set(request, { policy, report });

    return request;
  }

  function preparedReport(request: PaidPreparedRequest, policy: P) {
    checkPolicy(policy);
    const origin = prepared.get(request);

    if (!origin || origin.policy !== policy) {
      return fail();
    }

    return origin.report;
  }

  return { registerRequest, preparedReport };
}
