import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AdmissionLimited, IdempotencyConflict, type ScanLedger } from '../ledger/ledger.js';
import { imageFailureDetail } from '../oci/image-failure.js';
import type { Identity } from '../security/identity.js';
import type { ScanSessionGuard } from './browser-scan-session.js';
import { receipt, type Receipt } from './scan-names.js';
import { parseScanRequest, type ScanRequest } from './scan-request.js';
import { unavailable } from './scan-responses.js';

type Rejection = 'INVALID_REQUEST' | 'UNSUPPORTED' | 'CAPACITY' | 'EGRESS';

// Bound to one request. The service owns the permit, async probes and final
// session fence. A replay must never spend a second admission or resolve a tag.
export class ScanAdmission {
  constructor(
    private readonly ledger: ScanLedger,
    private readonly identity: Identity,
  ) {}

  reject(reason: Rejection): void {
    try {
      this.ledger.audit(this.identity.subject, 'unknown', 'unknown', 'rejected', reason);
    } catch {
      throw unavailable();
    }
  }

  parse(body: unknown, registries: ReadonlySet<string>): ScanRequest {
    try {
      return parseScanRequest(body, registries);
    } catch {
      this.reject('INVALID_REQUEST');
      throw new BadRequestException({ errorCode: 'INVALID_SCAN_REQUEST' });
    }
  }

  // Compare the original request fingerprint even if a concurrent resolution
  // of a mutable tag pointed at a different digest.
  existing(request: ScanRequest) {
    let existing;
    try {
      existing = this.ledger.findByKey(this.identity.subject, request.idempotencyKey);
    } catch {
      throw unavailable();
    }

    if (existing && existing.fingerprint !== request.fingerprint) {
      throw new ConflictException({ errorCode: 'IDEMPOTENCY_CONFLICT' });
    }

    return existing;
  }

  recover(
    error: unknown,
    request: ScanRequest,
    guard: ScanSessionGuard,
    detailsEnabled: () => boolean,
  ): Receipt {
    if (error instanceof IdempotencyConflict || error instanceof AdmissionLimited) {
      const replay = this.existing(request);

      if (replay) {
        return guard(() => receipt(replay.scanId));
      }

      if (error instanceof AdmissionLimited) {
        this.reject('CAPACITY');
        throw new HttpException(
          { errorCode: 'SCAN_CAPACITY', retryAfterSeconds: 60 },
          HttpStatus.TOO_MANY_REQUESTS,
        );
      }

      throw new ConflictException({ errorCode: 'IDEMPOTENCY_CONFLICT' });
    }

    if (error instanceof ServiceUnavailableException || error instanceof HttpException) {
      throw error;
    }

    this.reject('EGRESS');
    // Never send registry responses, raw SQLite diagnostics or signed URLs.
    throw unavailable(detailsEnabled() ? imageFailureDetail(error) : undefined);
  }
}
