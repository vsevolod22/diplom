import { Body, Controller, Get, HttpException, Inject, Param, Post, Req, Res } from '@nestjs/common';
import type { IncomingMessage, ServerResponse } from 'node:http';
import type { BrowserRequest } from '../llm/browser-identity.js';
import { GITHUB_FULL_SUMMARY_SELECTOR } from '../llm/github-summary-context.js';
import { githubAttemptUsageHeaders } from '../llm/github-attempt-usage.js';
import { LlmService } from '../llm/llm.service.js';
import { diagnosticHeaders } from '../llm/provider-diagnostic.js';

@Controller('api/v1/browser/github-scans/:scanId/luna/:findingId')
export class GitHubLunaController {
  constructor(@Inject(LlmService) private readonly llm: LlmService) {}

  @Get()
  context(
    @Req() req: BrowserRequest,
    @Res() res: ServerResponse,
    @Param('scanId') scanId: string,
    @Param('findingId') findingId: string,
  ): void {
    this.llm.githubLunaContext(req, scanId, findingId, (context) => this.write(res, context));
  }

  @Post()
  async explain(
    @Req() req: IncomingMessage,
    @Res() res: ServerResponse,
    @Param('scanId') scanId: string,
    @Param('findingId') findingId: string,
    @Body() body: unknown,
  ): Promise<void> {
    const controller = new AbortController();
    const abort = () => controller.abort();
    req.on('aborted', abort);
    res.on('close', abort);
    try {
      if (req.aborted || res.destroyed) {
        controller.abort();
      }

      const result = await this.llm.summaryForBrowser(req, scanId, body, controller.signal, findingId);
      const selection = result.value.contextSelection;
      const value = {
        scanId,
        findingId,
        reportVersion: result.value.reportVersion,
        explanation: result.value.hypotheses.map((item) => item.text),
        ...(findingId === GITHUB_FULL_SUMMARY_SELECTOR
          ? {
              citations: result.value.hypotheses.map((item) => item.citations),
              findingCount: result.value.findingCount ?? null,
              selection: selection
                ? {
                    totalFindings: selection.totalFindings,
                    selectedFindings: selection.selectedFindings,
                    omittedFindings: selection.omittedFindings,
                  }
                : null,
            }
          : {}),
      };
      result.write(() => this.write(res, value));
    } catch (error) {
      // The global LLM filter normally handles this, but @Res() handlers that
      // fail after a durable/provider stage must never leave an empty reply.
      if (!this.writeError(res, error)) {
        throw error;
      }
    } finally {
      req.off('aborted', abort);
      res.off('close', abort);
    }
  }

  private write(res: ServerResponse, value: unknown): void {
    res.writeHead(200, { 'content-type': 'application/json', 'cache-control': 'no-store' });
    res.end(JSON.stringify(value));
  }
  private writeError(res: ServerResponse, error: unknown): boolean {
    if (res.headersSent || res.destroyed || res.writableEnded) {
      return false;
    }

    const status = error instanceof HttpException ? error.getStatus() : 503;
    const body = error instanceof HttpException ? error.getResponse() : undefined;
    const code =
      body &&
      typeof body === 'object' &&
      'errorCode' in body &&
      typeof body.errorCode === 'string' &&
      new Set([
        'LLM_CONTEXT_LIMIT',
        'LLM_RESPONSE_LIMIT',
        'LLM_HISTORY_CAPACITY',
        'LLM_HISTORY_UNAVAILABLE',
        'LLM_PROVIDER_UNAVAILABLE',
        'LLM_PROVIDER_RATE_LIMITED',
        'LLM_PROVIDER_AUTH_FAILED',
        'LLM_PROVIDER_TIMEOUT',
        'LLM_INVALID_RESPONSE',
        'LLM_QUOTA_EXCEEDED',
        'LLM_QUOTA_UNAVAILABLE',
        'LLM_STALE_REPORT',
        'LLM_STALE_POLICY',
        'LLM_CONSENT_REQUIRED',
        'LLM_SOURCE_ALREADY_SENT',
        'LLM_REPORT_UNAVAILABLE',
        'LLM_NO_EVIDENCE',
        'LLM_REQUEST_ABORTED',
        'LLM_CAPACITY',
        'LLM_CONFIGURATION_UNAVAILABLE',
        'LLM_INVALID_REQUEST',
      ]).has(body.errorCode)
        ? body.errorCode
        : 'LLM_UNAVAILABLE';
    res.writeHead(status >= 400 && status <= 599 ? status : 500, {
      'content-type': 'application/json',
      'cache-control': 'no-store',
      ...diagnosticHeaders(error),
      ...githubAttemptUsageHeaders(error),
    });
    res.end(JSON.stringify({ errorCode: code }));

    return true;
  }
}
