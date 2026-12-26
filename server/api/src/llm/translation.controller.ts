import { Body, Controller, Get, Inject, Param, Post, Query, Req, Res } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { BrowserRequest } from './browser-identity.js';
import { LlmService } from './llm.service.js';
import {
  releaseLlmResponse,
  safeLlmOperation,
  watchDisconnect,
  writeLlmJson,
} from './llm-browser-response.js';
import type { TranslationResult } from './translation.service.js';

// Registered exclusively by PublicImageModule, not the legacy LlmModule.
@Controller('api/v1/browser/scans/:scanId/llm/translation')
export class TranslationController {
  constructor(@Inject(LlmService) private readonly llm: LlmService) {}
  @Get('context')
  async context(
    @Req() req: BrowserRequest,
    @Res() res: ServerResponse,
    @Param('scanId') scanId: string,
    @Query() query: unknown,
  ) {
    const result = await safeLlmOperation(() => this.llm.translation().context(req, scanId, query));
    await safeLlmOperation(() => writeLlmJson(res, result));
  }
  @Get('readiness')
  async readiness(@Req() req: BrowserRequest, @Res() res: ServerResponse, @Param('scanId') scanId: string) {
    const result = await safeLlmOperation(() => this.llm.translation().readiness(req, scanId));
    await safeLlmOperation(() => writeLlmJson(res, result));
  }
  @Post()
  async translate(
    @Req() req: IncomingMessage,
    @Res() res: ServerResponse,
    @Param('scanId') scanId: string,
    @Body() body: unknown,
  ) {
    const { signal, detach } = watchDisconnect(req, res);
    let result: TranslationResult | undefined;
    try {
      result = await safeLlmOperation(() => this.llm.translation().generate(req, scanId, body, signal));
      await safeLlmOperation(() => writeLlmJson(res, result!));
    } finally {
      releaseLlmResponse(result, detach);
    }
  }
}
