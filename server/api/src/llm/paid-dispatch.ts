import { BadGatewayException } from '@nestjs/common';
import type { OpenAiOperation } from './openai-response-contract.js';
import type { PaidPreparedRequest } from './paid-prepared-request.js';
import type { TokenReserve } from './paid-token-usage.js';
import { diagnose, stoppedDiagnostic, type FailurePhase, type FailureReason } from './provider-diagnostic.js';

// Each provider fixes its own endpoint. Only the synchronous guard can authorize a write.
export type GuardedTransport<Endpoint extends string> = Readonly<{
  sendGuarded(
    endpoint: Endpoint,
    init: RequestInit,
    guard: (send: () => undefined) => void,
  ): Promise<Response>;
}>;
export type PaidBinding = Readonly<{
  operation: OpenAiOperation;
  policyVersion: string;
  requestHash: string;
  reserve: TokenReserve;
}>;
export type PaidAccounting<Usage> = Readonly<{
  assertReserved(binding: PaidBinding): boolean;
  // Even a rejected answer can cost. Persist the observation before returning true.
  observe(binding: PaidBinding, usage: Usage): boolean;
}>;
// Recheck owner, session, consent and report, then atomically mark the attempt
// dispatched before send. The provider cannot release or refund an unknown charge.
export type PaidSendGuard = (binding: PaidBinding, send: () => undefined) => void;

export const failed = (phase: FailurePhase, reason: FailureReason) =>
  diagnose(new BadGatewayException({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' }), phase, reason);

export function stoppedError(signal: AbortSignal): BadGatewayException {
  const error = new BadGatewayException({ errorCode: 'LLM_PROVIDER_UNAVAILABLE' });
  stoppedDiagnostic(signal, error);

  return error;
}

export function checkPaidTransport<Endpoint extends string>(
  key: string,
  transport: GuardedTransport<Endpoint>,
  configurationError: () => Error,
) {
  if (
    typeof key !== 'string' ||
    !/^[A-Za-z0-9_-]{16,512}$/.test(key) ||
    !transport ||
    typeof transport.sendGuarded !== 'function'
  ) {
    throw configurationError();
  }
}

// The provider checks the request's origin first and owns its own attempt registry.
// Pre-abort keeps it unused; a failed reservation check consumes this request.
export function beginPaidDispatch<Usage>(
  attempted: WeakSet<PaidPreparedRequest>,
  request: PaidPreparedRequest,
  signal: AbortSignal,
  accounting: PaidAccounting<Usage>,
  guard: PaidSendGuard,
  configurationError: () => Error,
): PaidBinding {
  if (
    !accounting ||
    typeof accounting.assertReserved !== 'function' ||
    typeof accounting.observe !== 'function' ||
    typeof guard !== 'function'
  ) {
    throw configurationError();
  }

  if (signal.aborted) {
    throw stoppedError(signal);
  }

  if (attempted.has(request)) {
    throw failed('request', 'rejected');
  }

  attempted.add(request);
  const binding = Object.freeze({
    operation: request.operation,
    policyVersion: request.policyVersion,
    requestHash: request.hash,
    reserve: request.reserve,
  });
  try {
    if (accounting.assertReserved(binding) !== true) {
      throw failed('accounting', 'rejected');
    }
  } catch {
    throw failed('accounting', 'rejected');
  }

  return binding;
}
