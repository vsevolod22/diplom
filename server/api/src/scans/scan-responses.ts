import {
  BadRequestException,
  ConflictException,
  HttpException,
  HttpStatus,
  NotFoundException,
  ServiceUnavailableException,
} from '@nestjs/common';
import { FindingReviewError } from '../ledger/finding-review.js';
import type { ScanLedger } from '../ledger/ledger.js';
import type { ImageFailureDetail } from '../oci/image-failure.js';
import type { LocalExecutionBinding } from '../oci/nginx-local-policy.js';
import type { ImageSuggestion } from './image-search.js';

export function unavailable(failureDetail?: ImageFailureDetail) {
  return new ServiceUnavailableException({
    errorCode: 'SCANNER_UNAVAILABLE',
    ...(failureDetail ? { failureDetail } : {}),
  });
}

export function eligibilityLimit(
  limitReason: 'rate' | 'concurrency' | 'capacity',
  retryAfterSeconds: number,
) {
  return new HttpException(
    {
      errorCode: limitReason === 'capacity' ? 'IMAGE_SEARCH_CAPACITY' : 'IMAGE_SEARCH_RATE_LIMITED',
      limitReason,
      retryAfterSeconds,
    },
    HttpStatus.TOO_MANY_REQUESTS,
  );
}

type EligibilityContext = {
  imageReference: string;
  eligibility: ImageSuggestion['eligibility'];
  allowedCheckSets: readonly (readonly string[])[];
  binding: LocalExecutionBinding | undefined;
};

export function eligibilityResponse(
  { imageReference, eligibility, allowedCheckSets, binding }: EligibilityContext,
  reason: string,
  failureDetail?: ImageFailureDetail,
) {
  return {
    imageReference,
    eligible: reason === 'READY',
    ...(failureDetail ? { failureDetail } : {}),
    eligibility,
    allowedCheckSets,
    ...(binding ? { qualificationId: binding.qualificationId } : {}),
    reason,
  };
}

export function cancellationResponse(scanId: string, outcome: ReturnType<ScanLedger['cancel']>) {
  if (outcome === 'not_found') {
    throw new NotFoundException();
  }

  if (outcome === 'conflict') {
    throw new ConflictException({ errorCode: 'SCAN_TERMINAL' });
  }

  return { scanId, state: 'cancelled' };
}

export function findingReviewException(error: unknown) {
  if (error instanceof FindingReviewError) {
    switch (error.kind) {
      case 'not_found':
        return new NotFoundException();
      case 'invalid':
        return new BadRequestException({ errorCode: 'INVALID_ANALYST_REVIEW' });
      case 'stale':
        return new ConflictException({ errorCode: 'ANALYST_REVIEW_STALE' });
      case 'limit':
        return new ConflictException({ errorCode: 'ANALYST_REVIEW_LIMIT' });
    }
  }

  return new ServiceUnavailableException({ errorCode: 'ANALYST_REVIEW_UNAVAILABLE' });
}
