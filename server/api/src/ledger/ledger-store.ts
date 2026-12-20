import { Injectable, OnModuleDestroy } from '@nestjs/common';
import { ScanLedger } from './ledger.js';

@Injectable()
export class LedgerStore implements OnModuleDestroy {
  private readonly handle: ScanLedger | undefined;
  private readonly reviewsRequested = process.env.SCAN_ANALYST_REVIEWS_ENABLED === 'true';

  constructor() {
    // A missing durable volume must never silently become an in-memory ledger.
    if (process.env.SCAN_LEDGER_PATH) {
      this.handle = new ScanLedger(process.env.SCAN_LEDGER_PATH, undefined, {
        initializeFindingReviews: this.reviewsRequested,
      });
    }
  }

  get ledger(): ScanLedger | undefined {
    return this.handle;
  }
  get findingReviewLedger(): ScanLedger | undefined {
    return this.reviewsRequested && this.handle?.supportsFindingReviews ? this.handle : undefined;
  }
  onModuleDestroy(): void {
    this.handle?.close();
  }
}
