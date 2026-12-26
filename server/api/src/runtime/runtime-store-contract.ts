import { createHash, createPublicKey } from 'node:crypto';
import {
  exact,
  HEX,
  ID,
  one,
  str,
  target,
  type Capture,
  type ImageLink,
  type Mode,
  type Report,
  type Target,
} from '../../../runtime/src/contract.js';

export class RuntimeFault extends Error {
  constructor(
    readonly code: string,
    readonly status = 400,
  ) {
    super(code);
  }
}

export function fault(code: string, status = 400): never {
  throw new RuntimeFault(code, status);
}

export type Enrollment = {
  subject: string;
  target: Target;
  signerId: string;
  publicKey: string;
  fingerprint: string;
  sourceVersion: 'operator-runtime-v1';
};

export type Authority = {
  subject: string;
  target: Target;
  consentId: string;
  nonce: string;
  expiresAt: number;
  epoch: number;
  brokerSubject: string;
};

export type RecordRow = { record: string };
export type CaptureRow = {
  id: string;
  subject: string;
  fingerprint: string;
  consent_id: string;
  epoch: number;
  attempt: number;
  state: string;
  report: string;
  created_at: number;
};

// Operator input is checked before starting the enrollment transaction.
export function checkEnrollment(input: Enrollment): void {
  exact(input, ['subject', 'target', 'signerId', 'publicKey', 'fingerprint', 'sourceVersion']);
  str(input.subject, /^[A-Za-z0-9:_-]{1,128}$/);
  target(input.target);
  str(input.signerId, ID);
  str(input.fingerprint, HEX);
  one(input.sourceVersion, ['operator-runtime-v1']);
  str(input.publicKey, /^[A-Za-z0-9+/]{40,128}={0,2}$/);
  const der = Buffer.from(input.publicKey, 'base64');
  const key = createPublicKey({ key: der, format: 'der', type: 'spki' });

  if (
    key.asymmetricKeyType !== 'ed25519' ||
    createHash('sha256').update(der).digest('hex') !== input.fingerprint ||
    der.toString('base64') !== input.publicKey
  ) {
    fault('INVALID_RUNTIME_INPUT');
  }
}

export function allowsMode(enrollment: Enrollment, mode: Mode): boolean {
  return mode === 'imported-historical' ? enrollment.target.importAllowed : enrollment.target.liveAllowed;
}

export function checkCaptureBinding(evidence: Capture, authority: Authority, row: CaptureRow): void {
  if (
    evidence.binding.nonce !== authority.nonce ||
    evidence.binding.consentId !== authority.consentId ||
    evidence.binding.authorityEpoch !== authority.epoch ||
    authority.epoch !== row.epoch ||
    evidence.snapshot.containerId !== authority.target.containerId ||
    evidence.snapshot.context.id !== authority.target.context ||
    evidence.snapshot.context.version !== authority.target.contextVersion
  ) {
    fault('NOT_AUTHORIZED', 403);
  }
}

export function checkImportBinding(
  enrollment: Enrollment,
  authority: Authority,
  provenance: Report['provenance'],
  nonce?: string,
): void {
  if (
    !provenance ||
    enrollment.signerId !== provenance.signerId ||
    enrollment.sourceVersion !== provenance.sourceVersion ||
    nonce !== authority.nonce
  ) {
    fault('NOT_AUTHORIZED', 403);
  }
}

export function checkImageBinding(capture: Report, input: ImageLink): void {
  if (
    !capture.evidence ||
    capture.state !== 'completed' ||
    input.captureHash !== capture.evidence.hash ||
    input.configDigest !== capture.evidence.imageConfigDigest
  ) {
    fault('IMAGE_IDENTITY_MISMATCH');
  }
}
