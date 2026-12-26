import {
  BadRequestException,
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  Inject,
  NotFoundException,
  Optional,
  Param,
  Post,
  Query,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import { HttpAdapterHost } from '@nestjs/core';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { AuthStore } from '../auth/auth.store.js';
import { originForRequest } from '../auth/auth.controller.js';
import {
  browserIdentity,
  BROWSER_SCAN_LOCAL_ORIGIN,
  type BrowserRequest,
  type BrowserScanLocalOrigin,
} from '../llm/browser-identity.js';
import { ScansService } from './scans.service.js';
import type { ReportKind } from './report-query.js';
import type { Identity } from '../security/identity.js';
import { ImageSearchSessions } from './image-search.js';
import { browserScanSession } from './browser-scan-session.js';
import { parseRuntimeJson } from '../runtime/runtime-json.js';

const reviewRoute = ':scanId/vuln/:findingId/review';
const reviewPath = /^\/api\/v1\/browser\/scans\/([^/]+)\/vuln\/([^/]+)\/review\/?$/i;
const invalidReview = () => new BadRequestException({ errorCode: 'INVALID_ANALYST_REVIEW' });

function readReviewBody(req: IncomingMessage): Promise<unknown> {
  const length = req.headers['content-length'];

  if (
    length === undefined ||
    !/^[1-9][0-9]{0,3}$/.test(length) ||
    Number(length) > 4096 ||
    req.headers['content-encoding'] !== undefined ||
    req.headers['transfer-encoding'] !== undefined ||
    !/^application\/json(?:\s*;\s*charset=utf-8)?\s*$/i.test(req.headers['content-type'] ?? '')
  ) {
    throw invalidReview();
  }

  const expected = Number(length);

  return new Promise((resolve, reject) => {
    const chunks: Buffer[] = [];
    let received = 0;
    function cleanup() {
      clearTimeout(timer);
      req.off('data', onData).off('end', onEnd).off('error', fail).off('close', fail);
    }

    function fail() {
      cleanup();
      reject(invalidReview());
    }

    function onData(chunk: Buffer) {
      received += chunk.length;

      if (received > expected) {
        fail();
      } else {
        chunks.push(chunk);
      }
    }

    function onEnd() {
      cleanup();
      try {
        if (received !== expected) {
          throw invalidReview();
        }

        resolve(parseRuntimeJson(Buffer.concat(chunks, received)));
      } catch {
        reject(invalidReview());
      }
    }

    const timer = setTimeout(fail, 5000);
    req.on('data', onData).once('end', onEnd).once('error', fail).once('close', fail);
  });
}

// The browser never receives a bearer token. The shared cookie bridge keeps the
// internal JWT-only scan controller's authentication independent.
@Controller('api/v1/browser/scans')
export class BrowserScansController {
  private readonly imageSearch: ImageSearchSessions;
  private readonly reviewIntake = new WeakMap<
    IncomingMessage,
    { session: ReturnType<typeof browserScanSession>; body: unknown }
  >();
  constructor(
    @Inject(AuthStore) private readonly store: AuthStore,
    @Inject(ScansService) private readonly scans: ScansService,
    @Optional()
    @Inject(BROWSER_SCAN_LOCAL_ORIGIN)
    private readonly localOrigin: BrowserScanLocalOrigin = 'http://127.0.0.1:8080',
    @Optional() @Inject(HttpAdapterHost) adapters?: HttpAdapterHost,
  ) {
    this.imageSearch = new ImageSearchSessions(undefined, undefined, (item) =>
      this.scans.imageSuggestion(item),
    );
    // Nest initializes its JSON parser before guards/controllers. Install this route's intake
    // during construction so even malformed JSON cannot bypass the cookie/ownership check.
    adapters?.httpAdapter?.use(this.intakeFindingReview.bind(this));
  }

  private async intakeFindingReview(
    req: IncomingMessage & { path?: string },
    response: ServerResponse,
    next: (error?: unknown) => void,
  ): Promise<void> {
    if ((req.method !== 'POST' && req.method !== 'GET') || this.reviewIntake.has(req)) {
      return next();
    }

    const match = reviewPath.exec(req.path ?? req.url?.split('?', 1)[0] ?? '');

    if (!match) {
      return next();
    }

    response.setHeader('Cache-Control', 'no-store');
    try {
      // Use the shared cookie/session bridge and Origin policy, but not the 1 KiB
      // request limit for scan creation: review reasons have their own UTF-8 budget.
      const session =
        req.method === 'POST' ? browserScanSession(this.store, req, false, this.localOrigin) : undefined;

      if (session) {
        originForRequest(req);
      }

      let scanId: string, findingId: string;
      try {
        [scanId, findingId] = [decodeURIComponent(match[1]), decodeURIComponent(match[2])];
      } catch {
        if (!session) {
          this.identity(req);
        }

        throw new NotFoundException();
      }

      if (!session) {
        return next();
      }

      this.scans.checkFindingReviewAccess(session.identity, scanId, findingId, session.guard);
      const body = await readReviewBody(req);
      this.reviewIntake.set(req, { session, body });
    } catch (error) {
      if (req.method === 'POST' && !req.readableEnded) {
        response.setHeader('Connection', 'close');
      }

      return next(error);
    }
    next();
  }

  private identity(req: BrowserRequest, mutation = false): Identity {
    return browserIdentity(this.store, req, mutation, this.localOrigin);
  }

  @Get('images')
  @Header('Cache-Control', 'no-store')
  searchImages(
    @Req() req: BrowserRequest,
    @Query('q') query?: string,
    @Query('generation') generation?: string,
    @Query('cursor') cursor?: string,
    @Query('repository') repository?: string,
  ) {
    const { subject } = this.identity(req);

    return this.imageSearch.search(subject, query, generation, cursor, repository);
  }

  private async withRetryHeaders(response: ServerResponse, operation: () => Promise<unknown>) {
    response.setHeader('Cache-Control', 'no-store');
    try {
      return await operation();
    } catch (error) {
      if (error instanceof HttpException && error.getStatus() === 429) {
        const body = error.getResponse();
        const seconds =
          typeof body === 'object' && body !== null && 'retryAfterSeconds' in body
            ? body.retryAfterSeconds
            : undefined;

        if (typeof seconds === 'number' && Number.isInteger(seconds) && seconds >= 1 && seconds <= 60) {
          response.setHeader('Retry-After', String(seconds));
        }
      }

      throw error;
    }
  }

  @Post('images/eligibility')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  eligibility(
    @Req() req: BrowserRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    return this.withRetryHeaders(response, () => this.scans.eligibility(this.identity(req, true), body));
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @HttpCode(202)
  create(
    @Req() req: BrowserRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) response: ServerResponse,
  ) {
    return this.withRetryHeaders(response, () => {
      const { identity, guard } = browserScanSession(this.store, req, true, this.localOrigin);

      return this.scans.create(identity, body, guard);
    });
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() req: BrowserRequest, @Query('cursor') cursor?: string, @Query('limit') limit?: string) {
    return this.scans.list(this.identity(req), cursor, limit);
  }

  @Post(':scanId/cancel')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  cancel(@Req() req: BrowserRequest, @Param('scanId') id: string, @Body() body: unknown) {
    const { identity, guard } = browserScanSession(this.store, req, true, this.localOrigin);

    return this.scans.cancel(identity, id, body, guard);
  }

  @Get(':scanId')
  @Header('Cache-Control', 'no-store')
  status(@Req() req: BrowserRequest, @Param('scanId') id: string) {
    return this.scans.status(this.identity(req), id);
  }

  private report(req: BrowserRequest, id: string, kind: ReportKind, query: unknown) {
    return this.scans.report(this.identity(req), id, kind, query);
  }

  @Get(':scanId/results')
  @Header('Cache-Control', 'no-store')
  results(@Req() req: BrowserRequest, @Param('scanId') id: string, @Query() query: unknown) {
    return this.report(req, id, 'secret', query);
  }

  @Get(':scanId/sbom')
  @Header('Cache-Control', 'no-store')
  sbom(@Req() req: BrowserRequest, @Param('scanId') id: string, @Query() query: unknown) {
    return this.report(req, id, 'sbom', query);
  }

  @Get(':scanId/sbom/dependencies')
  @Header('Cache-Control', 'no-store')
  sbomDependencies(@Req() req: BrowserRequest, @Param('scanId') id: string) {
    return this.scans.sbomDependencies(this.identity(req), id);
  }

  @Get(':scanId/vuln')
  @Header('Cache-Control', 'no-store')
  vuln(@Req() req: BrowserRequest, @Param('scanId') id: string, @Query() query: unknown) {
    return this.report(req, id, 'vuln', query);
  }

  @Get(reviewRoute)
  @Header('Cache-Control', 'no-store')
  findingReview(
    @Req() req: BrowserRequest,
    @Param('scanId') scanId: string,
    @Param('findingId') findingId: string,
  ) {
    const { identity, guard } = browserScanSession(this.store, req, false, this.localOrigin);

    return this.scans.findingReview(identity, scanId, findingId, guard);
  }

  @Post(reviewRoute)
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  appendFindingReview(
    @Req() req: IncomingMessage,
    @Param('scanId') scanId: string,
    @Param('findingId') findingId: string,
  ) {
    const intake = this.reviewIntake.get(req);

    if (!intake) {
      throw new ServiceUnavailableException({ errorCode: 'ANALYST_REVIEW_UNAVAILABLE' });
    }

    const { session, body } = intake;

    return this.scans.appendFindingReview(session.identity, scanId, findingId, body, session.guard);
  }

  @Get(':scanId/events')
  @Header('Cache-Control', 'no-store')
  events(@Req() req: BrowserRequest, @Param('scanId') id: string, @Res() response: ServerResponse): void {
    const { identity, guard } = browserScanSession(this.store, req, false, this.localOrigin);
    this.scans.events(identity, id, req.headers['last-event-id'], response, guard);
  }
}
