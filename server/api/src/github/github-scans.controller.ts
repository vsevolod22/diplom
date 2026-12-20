import {
  BadRequestException,
  Body,
  ConflictException,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  Inject,
  NotFoundException,
  Param,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { AuthStore } from '../auth/auth.store.js';
import { AdmissionLimited, IdempotencyConflict } from '../ledger/ledger.js';
import { LedgerStore } from '../ledger/ledger-store.js';
import {
  browserIdentity,
  BROWSER_SCAN_LOCAL_ORIGIN,
  type BrowserRequest,
  type BrowserScanLocalOrigin,
} from '../llm/browser-identity.js';
import { browserScanSession } from '../scans/browser-scan-session.js';
import { parseGitHubCommitUrl } from './github-commit-reference.js';

const uuid = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const pageCursor = /^[1-9]\d{0,14}:[1-9]\d{0,14}$/;
// Back off on shared saturation. This is not a prediction of job completion.
const CAPACITY_BACKOFF_SECONDS = 5;
const invalidRequest = () => new BadRequestException({ errorCode: 'INVALID_GITHUB_SCAN' });
const missingScan = () => new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });

function bodyRecord(body: unknown): Record<string, unknown> {
  if (!body || typeof body !== 'object' || Array.isArray(body)) {
    throw invalidRequest();
  }

  return body as Record<string, unknown>;
}

@Controller('api/v1/browser/github-scans')
export class GitHubScansController {
  constructor(
    @Inject(AuthStore) private readonly auth: AuthStore,
    @Inject(LedgerStore) private readonly store: LedgerStore,
    @Inject(BROWSER_SCAN_LOCAL_ORIGIN) private readonly localOrigin: BrowserScanLocalOrigin,
  ) {}

  private ledger() {
    const ledger = this.store.ledger;

    if (!ledger) {
      throw new ServiceUnavailableException({ errorCode: 'GITHUB_SCAN_UNAVAILABLE' });
    }

    return ledger;
  }

  @Post()
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  create(
    @Req() req: BrowserRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    const { identity, guard } = browserScanSession(this.auth, req, true, this.localOrigin);
    const data = bodyRecord(body);
    const reference = parseGitHubCommitUrl(data.commitUrl);
    const key = data.idempotencyKey;

    if (
      Object.keys(data).length !== 3 ||
      !reference ||
      data.authorized !== true ||
      typeof key !== 'string' ||
      !uuid.test(key)
    ) {
      throw invalidRequest();
    }

    try {
      const { scanId } = guard(() => this.ledger().enqueueGitHubScan(identity.subject, key, reference));

      return { scanId };
    } catch (error) {
      if (error instanceof AdmissionLimited) {
        response.setHeader('X-Scan-Limit', error.reason);
        const retryAfter =
          error.retryAfterSeconds ?? (error.reason === 'capacity' ? CAPACITY_BACKOFF_SECONDS : undefined);

        if (retryAfter !== undefined) {
          response.setHeader('Retry-After', String(retryAfter));
        }

        throw new HttpException({ errorCode: 'GITHUB_SCAN_CAPACITY' }, 429);
      }

      if (error instanceof IdempotencyConflict) {
        throw new ConflictException({ errorCode: 'IDEMPOTENCY_CONFLICT' });
      }

      throw error;
    }
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() req: BrowserRequest, @Query() query: Record<string, unknown>) {
    const { subject } = browserIdentity(this.auth, req, false, this.localOrigin);
    const { cursor } = query;

    if (
      Object.keys(query).some((key) => key !== 'cursor') ||
      (cursor !== undefined && (typeof cursor !== 'string' || !pageCursor.test(cursor)))
    ) {
      throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
    }

    try {
      return this.ledger().listGitHubScans(subject, cursor, 25);
    } catch (error) {
      if (error instanceof TypeError) {
        throw new BadRequestException({ errorCode: 'INVALID_PAGINATION' });
      }

      throw error;
    }
  }

  @Get(':scanId')
  @Header('Cache-Control', 'no-store')
  detail(@Req() req: BrowserRequest, @Param('scanId') scanId: string) {
    const { subject } = browserIdentity(this.auth, req, false, this.localOrigin);

    if (!uuid.test(scanId)) {
      throw missingScan();
    }

    const scan = this.ledger().readGitHubScan(scanId, subject);

    if (!scan) {
      throw missingScan();
    }

    return scan;
  }

  @Post(':scanId/cancel')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  cancel(@Req() req: BrowserRequest, @Param('scanId') scanId: string, @Body() body: unknown) {
    const { identity, guard } = browserScanSession(this.auth, req, true, this.localOrigin);

    if (!uuid.test(scanId)) {
      throw missingScan();
    }

    if (Object.keys(bodyRecord(body)).length !== 0) {
      throw invalidRequest();
    }

    const result = guard(() => this.ledger().cancelGitHubScan(scanId, identity.subject));

    if (result === 'not_found') {
      throw missingScan();
    }

    if (result === 'conflict') {
      throw new ConflictException({ errorCode: 'SCAN_ALREADY_FINISHED' });
    }

    return { state: 'cancelled' };
  }
}
