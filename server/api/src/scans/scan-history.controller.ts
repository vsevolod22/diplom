import {
  BadRequestException,
  Controller,
  Get,
  Header,
  Inject,
  Query,
  Req,
  ServiceUnavailableException,
} from '@nestjs/common';
import { AuthStore } from '../auth/auth.store.js';
import { LedgerStore } from '../ledger/ledger-store.js';
import {
  BROWSER_SCAN_LOCAL_ORIGIN,
  browserIdentity,
  type BrowserRequest,
  type BrowserScanLocalOrigin,
} from '../llm/browser-identity.js';

const queryKeys = ['source', 'state', 'q', 'cursor'];
const scanStates = ['queued', 'running', 'completed', 'partial', 'failed', 'cancelled'] as const;
const MAX_SEARCH_BYTES = 256;
const invalidQuery = () => new BadRequestException({ errorCode: 'INVALID_SCAN_HISTORY_QUERY' });
const invalidPagination = () => new BadRequestException({ errorCode: 'INVALID_PAGINATION' });

@Controller('api/v1/browser/scan-history')
export class ScanHistoryController {
  constructor(
    @Inject(AuthStore) private readonly auth: AuthStore,
    @Inject(LedgerStore) private readonly store: LedgerStore,
    @Inject(BROWSER_SCAN_LOCAL_ORIGIN) private readonly localOrigin: BrowserScanLocalOrigin,
  ) {}

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() req: BrowserRequest, @Query() query: Record<string, unknown>) {
    const { subject } = browserIdentity(this.auth, req, false, this.localOrigin);

    if (Object.keys(query).some((key) => !queryKeys.includes(key))) {
      throw invalidQuery();
    }

    const { source = 'all', state, q, cursor } = query;
    const selectedState = scanStates.find((value) => value === state);

    if (source !== 'all' && source !== 'image' && source !== 'github') {
      throw invalidQuery();
    }

    if (state !== undefined && selectedState === undefined) {
      throw invalidQuery();
    }

    if (
      q !== undefined &&
      (typeof q !== 'string' ||
        q.length > MAX_SEARCH_BYTES ||
        Buffer.byteLength(q, 'utf8') > MAX_SEARCH_BYTES ||
        /\p{Control}/u.test(q))
    ) {
      throw invalidQuery();
    }

    if (cursor !== undefined && typeof cursor !== 'string') {
      throw invalidPagination();
    }

    const ledger = this.store.ledger;

    if (!ledger) {
      throw new ServiceUnavailableException({ errorCode: 'SCAN_HISTORY_UNAVAILABLE' });
    }

    try {
      return ledger.listScanHistory(subject, { source, state: selectedState, q, cursor });
    } catch (error) {
      if (error instanceof TypeError) {
        throw invalidPagination();
      }

      throw error;
    }
  }
}
