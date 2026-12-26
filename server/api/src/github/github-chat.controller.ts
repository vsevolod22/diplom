import {
  Body,
  Controller,
  Get,
  Header,
  HttpException,
  Inject,
  Param,
  Post,
  Req,
  Res,
  ServiceUnavailableException,
} from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { BrowserRequest } from '../llm/browser-identity.js';
import { chatRepresentation } from '../llm/history-delivery.js';
import type { HistoryResult } from '../llm/history.service.js';
import { markGitHubAttemptUsage } from '../llm/github-attempt-usage.js';
import { LlmService } from '../llm/llm.service.js';
import {
  historyResponse,
  releaseLlmResponse,
  safeLlmOperation,
  watchDisconnect,
  writeChatDelivery,
  writeLlmJson,
} from '../llm/llm-browser-response.js';
import { diagnose } from '../llm/provider-diagnostic.js';

// Dedicated source-report chat family. Image scan routes remain unchanged and
// retain their own ownership/report binding checks.
@Controller('api/v1/browser/github-scans/:scanId/llm')
export class GitHubChatController {
  constructor(@Inject(LlmService) private readonly llm: LlmService) {}

  @Get('readiness')
  @Header('Cache-Control', 'no-store')
  readiness(@Req() req: BrowserRequest, @Param('scanId') scanId: string) {
    return safeLlmOperation(() => this.llm.sourceReadiness(req, scanId));
  }

  @Get('history')
  async history(@Req() req: BrowserRequest, @Res() res: ServerResponse, @Param('scanId') scanId: string) {
    return historyResponse(res, () => this.llm.githubHistory().read(req, scanId));
  }

  @Get('chat/context')
  async chatContext(@Req() req: BrowserRequest, @Res() res: ServerResponse, @Param('scanId') scanId: string) {
    return historyResponse(res, () => this.llm.githubHistory().context(req, scanId));
  }

  @Get('chat/usage')
  async chatUsage(@Req() req: BrowserRequest, @Res() res: ServerResponse, @Param('scanId') scanId: string) {
    return historyResponse(res, () => this.llm.githubHistory().usage(req, scanId));
  }

  @Post('history/decision')
  async decision(
    @Req() req: BrowserRequest,
    @Res() res: ServerResponse,
    @Param('scanId') scanId: string,
    @Body() body: unknown,
  ) {
    return historyResponse(res, () => this.llm.githubHistory().decision(req, scanId, body));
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
        this.llm.githubHistory().generate(req, scanId, body, signal, representation),
      );

      if (representation === 'ndjson') {
        await writeChatDelivery(res, result, signal);
      } else {
        writeLlmJson(res, result);
      }
    } catch (error) {
      const failure =
        error instanceof HttpException
          ? error
          : new ServiceUnavailableException({ errorCode: 'LLM_UNAVAILABLE' });

      if (!result) {
        markGitHubAttemptUsage(failure, false, false);
      } else if (result.delivery?.outcome === 'completed') {
        markGitHubAttemptUsage(failure, true, true);
        diagnose(failure, 'publication', 'rejected');
      }

      throw failure;
    } finally {
      releaseLlmResponse(result, detach);
    }
  }
}
