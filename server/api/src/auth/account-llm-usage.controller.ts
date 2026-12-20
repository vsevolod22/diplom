import { BadRequestException, Controller, Get, Inject, Req, Res } from '@nestjs/common';
import { tokenFrom } from './auth.controller.js';
import { AccountLlmUsageService, type AccountLlmUsage } from './account-llm-usage.service.js';

type Request = {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string };
  originalUrl?: string;
  url?: string;
};
type Response = { setHeader(name: string, value: string): void };

@Controller('api/v1/auth')
export class AccountLlmUsageController {
  constructor(@Inject(AccountLlmUsageService) private readonly service: AccountLlmUsageService) {}

  @Get('ai-usage')
  usage(@Req() req: Request, @Res({ passthrough: true }) res: Response): Promise<AccountLlmUsage> {
    // Set before validation so errors are private too. Like auth/me, this passive
    // GET uses only the cookie, not scan enrollment, JWT scopes or a POST Origin gate.
    res.setHeader('Cache-Control', 'no-store');

    if ((req.originalUrl ?? req.url ?? '').includes('?')) {
      throw new BadRequestException({ errorCode: 'INVALID_INPUT' });
    }

    return this.service.usage(tokenFrom(req));
  }
}
