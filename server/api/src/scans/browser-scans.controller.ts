import { Body, Controller, Get, Header, HttpCode, HttpException, Inject, Optional, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { ServerResponse } from 'node:http';
import { AuthStore } from '../auth/auth.store.js';
import { browserIdentity, BROWSER_SCAN_LOCAL_ORIGIN, type BrowserRequest, type BrowserScanLocalOrigin } from '../llm/browser-identity.js';
import { ScansService } from './scans.service.js';
import type { Identity } from '../security/identity.js';
import { ImageSearchSessions } from './image-search.js';
import { browserScanSession } from './browser-scan-session.js';


// The browser never receives a bearer token. The shared cookie bridge keeps the
// internal JWT-only scan controller's authentication independent.
@Controller('api/v1/browser/scans')
export class BrowserScansController {
  private readonly imageSearch: ImageSearchSessions;
  constructor(@Inject(AuthStore) private readonly store: AuthStore, @Inject(ScansService) private readonly scans: ScansService,
    @Optional() @Inject(BROWSER_SCAN_LOCAL_ORIGIN) private readonly localOrigin: BrowserScanLocalOrigin = 'http://127.0.0.1:8080') {
    this.imageSearch = new ImageSearchSessions(undefined, undefined, item => this.scans.imageSuggestion(item));
  }

  private identity(req: BrowserRequest, mutation = false): Identity {
    return browserIdentity(this.store, req, mutation, this.localOrigin);
  }

  @Get('images')
  @Header('Cache-Control', 'no-store')
  searchImages(@Req() req: BrowserRequest, @Query('q') query?: string, @Query('generation') generation?: string, @Query('cursor') cursor?: string,
    @Query('repository') repository?: string) {
    const { subject } = this.identity(req);
    return this.imageSearch.search(subject, query, generation, cursor, repository);
  }

  private async withRetryHeaders(response: ServerResponse, operation: () => Promise<unknown>) {
    response.setHeader('Cache-Control', 'no-store');
    try { return await operation(); }
    catch (error) {
      if (error instanceof HttpException && error.getStatus() === 429) {
        const body = error.getResponse();
        const seconds = typeof body === 'object' && body !== null && 'retryAfterSeconds' in body ? body.retryAfterSeconds : undefined;
        if (typeof seconds === 'number' && Number.isInteger(seconds) && seconds >= 1 && seconds <= 60)
          response.setHeader('Retry-After', String(seconds));
      }
      throw error;
    }
  }

  @Post('images/eligibility')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  eligibility(@Req() req: BrowserRequest, @Body() body: unknown, @Res({ passthrough: true }) response: ServerResponse) {
    return this.withRetryHeaders(response, () => this.scans.eligibility(this.identity(req, true), body));
  }

  @Post()
  @Header('Cache-Control', 'no-store')
  @HttpCode(202)
  create(@Req() req: BrowserRequest, @Body() body: unknown, @Res({ passthrough: true }) response: ServerResponse) {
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
    return this.scans.cancel(this.identity(req, true), id, body);
  }

  @Get(':scanId')
  @Header('Cache-Control', 'no-store')
  status(@Req() req: BrowserRequest, @Param('scanId') id: string) {
    return this.scans.status(this.identity(req), id);
  }

  @Get(':scanId/results')
  @Header('Cache-Control', 'no-store')
  results(@Req() req: BrowserRequest, @Param('scanId') id: string, @Query() query: unknown) {
    return this.scans.report(this.identity(req), id, 'secret', query);
  }

  @Get(':scanId/sbom')
  @Header('Cache-Control', 'no-store')
  sbom(@Req() req: BrowserRequest, @Param('scanId') id: string, @Query() query: unknown) {
    return this.scans.report(this.identity(req), id, 'sbom', query);
  }

  @Get(':scanId/sbom/dependencies')
  @Header('Cache-Control', 'no-store')
  sbomDependencies(@Req() req: BrowserRequest, @Param('scanId') id: string) {
    return this.scans.sbomDependencies(this.identity(req), id);
  }

  @Get(':scanId/vuln')
  @Header('Cache-Control', 'no-store')
  vuln(@Req() req: BrowserRequest, @Param('scanId') id: string, @Query() query: unknown) {
    return this.scans.report(this.identity(req), id, 'vuln', query);
  }

  @Get(':scanId/events')
  events(@Req() req: BrowserRequest, @Param('scanId') id: string, @Res() response: ServerResponse): void {
    const { identity, guard } = browserScanSession(this.store, req, false, this.localOrigin);
    this.scans.events(identity, id, req.headers['last-event-id'], response, guard);
  }
}
