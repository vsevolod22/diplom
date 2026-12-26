import { Body, Controller, Get, Header, HttpCode, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import { BrowserIdentity, type BrowserRequest } from './browser-identity.js';
import { LlmService } from './llm.service.js';
import type { HistoryResult } from './history.service.js';
import type { SummaryPublication } from './summary-result-cache.js';
import { chatRepresentation } from './history-delivery.js';
import {
  historyResponse,
  releaseLlmResponse,
  safeLlmOperation,
  watchDisconnect,
  writeChatDelivery,
  writeLlmJson,
} from './llm-browser-response.js';

@Controller('api/v1/browser/scans/:scanId/llm')
export class LlmController {
  constructor(
    @Inject(BrowserIdentity) private readonly identity: BrowserIdentity,
    @Inject(LlmService) private readonly llm: LlmService,
  ) {}
  @Get('context')
  @Header('Cache-Control', 'no-store')
  context(@Req() req: BrowserRequest, @Param('scanId') scanId: string) {
    return safeLlmOperation(() => this.llm.context(this.identity.resolve(req), scanId));
  }
  @Get('readiness')
  @Header('Cache-Control', 'no-store')
  readiness(@Req() req: BrowserRequest, @Param('scanId') scanId: string) {
    return safeLlmOperation(() => this.llm.readiness(this.identity.resolve(req), scanId));
  }
  @Get('usage')
  @Header('Cache-Control', 'no-store')
  usage(@Req() req: BrowserRequest, @Param('scanId') scanId: string) {
    return safeLlmOperation(() => this.llm.usage(this.identity.resolve(req), scanId));
  }
  @Get('summary')
  async existingSummary(
    @Req() req: BrowserRequest,
    @Res() res: ServerResponse,
    @Param('scanId') scanId: string,
  ) {
    const result = await safeLlmOperation(() => this.llm.readSummary(req, scanId));
    await safeLlmOperation(() => this.writeSummaryResponse(res, result));
  }
  private writeSummaryResponse(res: ServerResponse, result: SummaryPublication) {
    const body = JSON.stringify(result.value);
    result.write(() => {
      res.writeHead(200, {
        'content-type': 'application/json',
        'cache-control': 'no-store',
        'x-llm-summary-retention': 'durable-owner-scan',
      });
      res.end(body);
    });
  }
  @Post('summary')
  @HttpCode(200)
  @Header('Cache-Control', 'no-store')
  async summary(
    @Req() req: IncomingMessage,
    @Res({ passthrough: true }) res: ServerResponse,
    @Param('scanId') scanId: string,
    @Body() body: unknown,
  ) {
    const { signal, detach } = watchDisconnect(req, res);
    try {
      if (this.llm.summaryCacheEnabled()) {
        const result = await safeLlmOperation(() => this.llm.summaryForBrowser(req, scanId, body, signal));
        await safeLlmOperation(() => this.writeSummaryResponse(res, result));

        return;
      }

      return await safeLlmOperation(() =>
        this.llm.summary(() => this.identity.resolve(req, true), scanId, body, signal),
      );
    } finally {
      detach();
    }
  }
  @Get('history')
  async history(@Req() req: BrowserRequest, @Res() res: ServerResponse, @Param('scanId') scanId: string) {
    return historyResponse(res, () => this.llm.history().read(req, scanId));
  }
  @Get('chat/context')
  async chatContext(@Req() req: BrowserRequest, @Res() res: ServerResponse, @Param('scanId') scanId: string) {
    return historyResponse(res, () => this.llm.history().context(req, scanId));
  }
  @Get('chat/usage')
  async chatUsage(@Req() req: BrowserRequest, @Res() res: ServerResponse, @Param('scanId') scanId: string) {
    return historyResponse(res, () => this.llm.history().usage(req, scanId));
  }
  @Post('history/decision')
  async decision(
    @Req() req: BrowserRequest,
    @Res() res: ServerResponse,
    @Param('scanId') scanId: string,
    @Body() body: unknown,
  ) {
    return historyResponse(res, () => this.llm.history().decision(req, scanId, body));
  }
  @Post('chat')
  async chat(
    @Req() req: IncomingMessage,
    @Res() res: ServerResponse,
    @Param('scanId') scanId: string,
    @Body() body: unknown,
  ) {
    const representation = chatRepresentation(req.headers.accept);
    const { signal, detach } = watchDisconnect(req, res);
    let result: HistoryResult | undefined;
    try {
      result = await safeLlmOperation(() =>
        this.llm.history().generate(req, scanId, body, signal, representation),
      );

      if (representation === 'ndjson') {
        await writeChatDelivery(res, result, signal);
      } else {
        writeLlmJson(res, result);
      }
    } finally {
      releaseLlmResponse(result, detach);
    }
  }
}
