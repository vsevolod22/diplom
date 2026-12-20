import {
  Controller,
  ForbiddenException,
  Get,
  Header,
  HttpCode,
  HttpException,
  Inject,
  NotFoundException,
  Optional,
  Param,
  Post,
  Req,
} from '@nestjs/common';
import type { IncomingMessage } from 'node:http';
import { originForRequest } from '../auth/auth.controller.js';
import { AuthStore } from '../auth/auth.store.js';
import { BROWSER_SCAN_LOCAL_ORIGIN, type BrowserScanLocalOrigin } from '../llm/browser-identity.js';
import { browserScanSession } from '../scans/browser-scan-session.js';
import { ArchiveService } from './archive.service.js';
import { MAX_UPLOAD_BYTES } from './contract.js';
import { archiveId } from './public-contract.js';

const missing = () => new NotFoundException({ errorCode: 'SCAN_NOT_FOUND' });

@Controller('api/v1/browser/archive-scans')
export class ArchiveController {
  constructor(
    @Inject(AuthStore) private readonly auth: AuthStore,
    @Inject(ArchiveService) private readonly archives: ArchiveService,
    @Optional()
    @Inject(BROWSER_SCAN_LOCAL_ORIGIN)
    private readonly origin: BrowserScanLocalOrigin = 'http://127.0.0.1:8080',
  ) {}

  private session(req: IncomingMessage, jsonWrite = false) {
    const session = browserScanSession(this.auth, req, jsonWrite, this.origin);

    if (req.headers['x-archive-subject'] !== session.identity.subject) {
      throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DENIED' });
    }

    return session;
  }

  @Post()
  @HttpCode(202)
  @Header('Cache-Control', 'no-store')
  upload(@Req() req: IncomingMessage) {
    // The usual browser mutation guard requires 1 KiB JSON. Retain its origin
    // and account fences, but admit only one length-delimited multipart body.
    originForRequest(req);
    const { identity, guard } = this.session(req);
    const length = req.headers['content-length'];

    if (
      !length ||
      !/^[1-9]\d*$/.test(length) ||
      req.headers['transfer-encoding'] ||
      req.headers['content-encoding'] ||
      !/^multipart\/form-data;\s*boundary=[A-Za-z0-9._-]{1,70}$/i.test(req.headers['content-type'] ?? '')
    ) {
      throw new HttpException({ errorCode: 'INVALID_ARCHIVE' }, 400);
    }

    if (Number(length) > MAX_UPLOAD_BYTES) {
      throw new HttpException({ errorCode: 'ARCHIVE_TOO_LARGE' }, 413);
    }

    return this.archives.submit(req, identity.subject, guard);
  }

  @Get()
  @Header('Cache-Control', 'no-store')
  list(@Req() req: IncomingMessage) {
    return this.archives.list(this.session(req).identity.subject);
  }

  @Get(':scanId')
  @Header('Cache-Control', 'no-store')
  detail(@Req() req: IncomingMessage, @Param('scanId') id: string) {
    const { identity } = this.session(req);
    const row = archiveId.safeParse(id).success && this.archives.get(identity.subject, id);

    if (!row) {
      throw missing();
    }

    return row;
  }

  @Post(':scanId/cancel')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  cancel(@Req() req: IncomingMessage, @Param('scanId') id: string) {
    const { identity, guard } = this.session(req, true);

    if (!archiveId.safeParse(id).success || !guard(() => this.archives.cancel(identity.subject, id))) {
      throw missing();
    }

    return { state: 'cancelled' };
  }
}
