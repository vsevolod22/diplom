import {
  Body,
  Controller,
  Get,
  Header,
  HttpCode,
  HttpException,
  HttpStatus,
  Inject,
  Post,
  Put,
  Req,
  Res,
  UnauthorizedException,
} from '@nestjs/common';
import {
  AuthStore,
  REPORT_PREFERENCES_REVISION,
  validPassword,
  type AuthAction,
  type ChatConsent,
  type ReportPreferences,
  type SessionSnapshot,
  type User,
} from './auth.store.js';
import { PasswordResetService, type PasswordResetStatus } from './password-reset.service.js';

const COOKIE = 'demo_session';
// JSON escapes can use six bytes per byte of the 254-byte email and 128-byte password.
const CREDENTIAL_BODY_LIMIT = 3 * 1024;
type Request = {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string; encrypted?: boolean };
};
type RouteRequest = Request & { method: string; originalUrl: string };
type SettingsRoute = 'report-preferences' | 'chat-consent';
type Response = { setHeader(name: string, value: string): void };
const invalid = (status: HttpStatus, code: string): never => {
  throw new HttpException({ errorCode: code }, status);
};

export function originForRequest(req: Request): { secure: boolean } {
  const allowed = process.env.AUTH_ORIGIN;
  let url: URL;
  try {
    if (!allowed) {
      throw new Error('missing origin');
    }

    url = new URL(allowed);

    if (
      url.origin !== allowed ||
      url.username ||
      url.password ||
      url.pathname !== '/' ||
      url.search ||
      url.hash ||
      !['https:', 'http:'].includes(url.protocol)
    ) {
      throw new Error('invalid origin');
    }

    if (
      url.protocol === 'http:' &&
      !(
        process.env.AUTH_ALLOW_INSECURE_LOCAL_HTTP === 'true' &&
        ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname)
      )
    ) {
      throw new Error('insecure origin');
    }
  } catch {
    return invalid(HttpStatus.SERVICE_UNAVAILABLE, 'AUTH_UNAVAILABLE');
  }

  if (req.headers.origin !== allowed) {
    return invalid(HttpStatus.FORBIDDEN, 'INVALID_ORIGIN');
  }

  return { secure: url.protocol === 'https:' };
}

function credentials(body: unknown): { email: string; password: string } {
  const { email, password } = exactInput(body, ['email', 'password']);

  if (!validPassword(password)) {
    return invalid(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
  }

  return { email: normalizedEmail(email), password };
}

export function tokenFrom(req: Request): string | null {
  const header = req.headers.cookie;

  if (typeof header !== 'string') {
    return null;
  }

  const values = header
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part.startsWith(`${COOKIE}=`));

  if (values.length !== 1) {
    return null;
  }

  const token = values[0].slice(COOKIE.length + 1);

  return /^[A-Za-z0-9_-]{43}$/.test(token) ? token : null;
}

function setCookie(res: Response, token: string, secure: boolean): void {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=${token}; HttpOnly; SameSite=Lax; Path=/; Max-Age=604800${secure ? '; Secure' : ''}`,
  );
}

function clearCookie(res: Response, secure: boolean): void {
  res.setHeader(
    'Set-Cookie',
    `${COOKIE}=; HttpOnly; SameSite=Lax; Path=/; Max-Age=0${secure ? '; Secure' : ''}`,
  );
}

function exactInput(body: unknown, keys: string[]): Record<string, unknown> {
  if (
    !body ||
    typeof body !== 'object' ||
    Array.isArray(body) ||
    Object.keys(body).sort().join(',') !== keys.sort().join(',')
  ) {
    return invalid(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
  }

  return body as Record<string, unknown>;
}

function reportPreferencesInput(body: unknown): Parameters<AuthStore['putReportPreferences']>[1] {
  const { subject, language, autoSummary, revision } = exactInput(body, [
    'subject',
    'language',
    'autoSummary',
    'revision',
  ]);

  if (
    typeof subject !== 'string' ||
    (language !== 'original' && language !== 'ru') ||
    typeof autoSummary !== 'boolean' ||
    revision !== REPORT_PREFERENCES_REVISION
  ) {
    return invalid(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
  }

  return { subject, language, autoSummary, revision };
}

function nullableHex(value: unknown, length: number): value is string | null {
  return value === null || (typeof value === 'string' && value.length === length && !/[^0-9a-f]/.test(value));
}

function normalizedEmail(value: unknown): string {
  if (typeof value !== 'string') {
    return invalid(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
  }

  const email = value.trim().toLowerCase();

  if (Buffer.byteLength(email) > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    return invalid(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
  }

  return email;
}

@Controller('api/v1/auth')
export class AuthController {
  constructor(
    @Inject(AuthStore) private readonly store: AuthStore,
    @Inject(PasswordResetService) private readonly reset: PasswordResetService,
  ) {}

  @Post('register')
  @Header('Cache-Control', 'no-store')
  async register(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ): Promise<User> {
    const { secure, email, password } = this.checkCredentials(req, body, 'register');
    const user = await this.store.register(email, password);

    if (!user) {
      return invalid(HttpStatus.CONFLICT, 'REGISTRATION_UNAVAILABLE');
    }

    return this.authenticatedResponse(req, res, user, secure);
  }

  @Post('login')
  @Header('Cache-Control', 'no-store')
  @HttpCode(200)
  async login(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ): Promise<User> {
    const { secure, email, password } = this.checkCredentials(req, body, 'login');
    const user = await this.store.login(email, password);

    if (!user) {
      throw new UnauthorizedException({ errorCode: 'INVALID_CREDENTIALS' });
    }

    return this.authenticatedResponse(req, res, user, secure);
  }

  private authenticatedResponse(req: Request, res: Response, user: User, secure: boolean): User {
    setCookie(res, this.store.createAuthenticatedSession(user, tokenFrom(req)), secure);

    return user;
  }

  @Post('logout')
  @Header('Cache-Control', 'no-store')
  @HttpCode(204)
  logout(@Req() req: Request, @Res({ passthrough: true }) res: Response): void {
    const { secure } = this.checkMutation(req);
    const token = tokenFrom(req);

    if (token) {
      this.store.revoke(token);
    } else {
      this.store.userForToken('');
    } // Check storage availability even for anonymous mutations.

    clearCookie(res, secure);
  }

  @Get('me')
  @Header('Cache-Control', 'no-store')
  me(@Req() req: Request): User {
    const token = tokenFrom(req);
    const user = this.store.userForToken(token ?? '');

    if (!user) {
      throw new UnauthorizedException({ errorCode: 'UNAUTHORIZED' });
    }

    return user;
  }

  @Get('report-preferences')
  @Header('Cache-Control', 'no-store')
  getReportPreferences(@Req() req: RouteRequest): Promise<ReportPreferences> {
    return this.safe(() => {
      this.checkSettingsRoute(req, 'GET', 'report-preferences');

      return this.store.getReportPreferences(this.currentSession(req));
    });
  }

  @Put('report-preferences')
  @Header('Cache-Control', 'no-store')
  putReportPreferences(@Req() req: RouteRequest, @Body() body: unknown): Promise<ReportPreferences> {
    return this.safe(() => {
      const snapshot = this.checkSettingsMutation(req, 'report-preferences');
      const input = reportPreferencesInput(body);

      return this.store.putReportPreferences(snapshot, input);
    });
  }

  @Get('chat-consent')
  @Header('Cache-Control', 'no-store')
  getChatConsent(@Req() req: RouteRequest, @Res({ passthrough: true }) res: Response): Promise<ChatConsent> {
    return this.safe(() => {
      this.checkSettingsRoute(req, 'GET', 'chat-consent');
      this.checkEmptyBody(req);

      return this.describeChatConsent(this.store.getChatConsent(this.currentSession(req)), res);
    });
  }

  @Put('chat-consent')
  @Header('Cache-Control', 'no-store')
  putChatConsent(
    @Req() req: RouteRequest,
    @Body() body: unknown,
    @Res({ passthrough: true }) res: Response,
  ): Promise<ChatConsent> {
    return this.safe(() => {
      const snapshot = this.checkSettingsMutation(req, 'chat-consent');
      const input = this.chatConsentInput(body);

      return this.describeChatConsent(this.store.putChatConsent(snapshot, input), res);
    });
  }

  private checkEmptyBody(req: Request): void {
    const length = req.headers['content-length'];

    if ((length !== undefined && length !== '0') || req.headers['transfer-encoding'] !== undefined) {
      return invalid(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
    }
  }

  private chatConsentInput(body: unknown): ChatConsent {
    const { subject, policyVersion, revision } = exactInput(body, ['subject', 'policyVersion', 'revision']);

    if (typeof subject !== 'string' || !nullableHex(policyVersion, 64) || !nullableHex(revision, 32)) {
      return invalid(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
    }

    return { subject, policyVersion, revision };
  }

  private describeChatConsent(consent: ChatConsent, res: Response): ChatConsent {
    if (!consent.policyVersion) {
      return consent;
    }

    try {
      const source = this.store.chatConsentSource?.(consent.policyVersion);

      if (source) {
        res.setHeader('X-Chat-Consent-Source', source);
      }
    } catch {
      // A provider configuration failure must not block reading or revoking a grant.
    }

    return consent;
  }

  @Post('change-password')
  @Header('Cache-Control', 'no-store')
  @HttpCode(204)
  async changePassword(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ): Promise<void> {
    return this.safe(async () => {
      const { secure, snapshot } = this.checkAccountMutation(req, 'change-password');
      const input = exactInput(body, ['currentPassword', 'newPassword']);

      if (!validPassword(input.currentPassword) || !validPassword(input.newPassword)) {
        return invalid(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
      }

      if (!(await this.store.changePassword(snapshot, input.currentPassword, input.newPassword))) {
        return invalid(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS');
      }

      clearCookie(res, secure);
    });
  }

  @Post('revoke-all')
  @Header('Cache-Control', 'no-store')
  @HttpCode(204)
  async revokeAll(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ): Promise<void> {
    return this.safe(async () => {
      const { secure, snapshot } = this.checkAccountMutation(req, 'revoke-all');
      const input = exactInput(body, ['currentPassword']);

      if (!validPassword(input.currentPassword)) {
        return invalid(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
      }

      if (!(await this.store.revokeAll(snapshot, input.currentPassword))) {
        return invalid(HttpStatus.UNAUTHORIZED, 'INVALID_CREDENTIALS');
      }

      clearCookie(res, secure);
    });
  }

  @Get('password-reset/status')
  @Header('Cache-Control', 'no-store')
  passwordResetStatus(): PasswordResetStatus {
    return this.reset.status();
  }

  @Post('password-reset/request')
  @Header('Cache-Control', 'no-store')
  @HttpCode(202)
  async requestPasswordReset(@Req() req: Request, @Body() body: unknown): Promise<{ status: 'accepted' }> {
    return this.safe(() => {
      this.checkMutation(req, 2048);
      this.reset.requireAvailable();
      const input = exactInput(body, ['email']);
      const email = normalizedEmail(input.email);
      this.limit('reset-request', email, req);
      this.reset.request(email);

      // Acceptance of a bounded recovery attempt, NOT confirmation of an account or delivery.
      return { status: 'accepted' as const };
    });
  }

  @Post('password-reset/confirm')
  @Header('Cache-Control', 'no-store')
  @HttpCode(204)
  async confirmPasswordReset(
    @Req() req: Request,
    @Res({ passthrough: true }) res: Response,
    @Body() body: unknown,
  ): Promise<void> {
    return this.safe(async () => {
      const { secure } = this.checkMutation(req, 2048);
      this.reset.requireAvailable();
      const input = exactInput(body, ['token', 'newPassword']);

      if (
        typeof input.token !== 'string' ||
        !/^[A-Za-z0-9_-]{43}$/.test(input.token) ||
        !validPassword(input.newPassword)
      ) {
        return invalid(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
      }

      this.limit('reset-confirm', input.token, req);

      if (!(await this.store.confirmPasswordReset(input.token, input.newPassword))) {
        return invalid(HttpStatus.BAD_REQUEST, 'INVALID_RESET_TOKEN');
      }

      clearCookie(res, secure);
    });
  }

  private checkCredentials(req: Request, body: unknown, action: 'register' | 'login') {
    const { secure } = this.checkMutation(req, CREDENTIAL_BODY_LIMIT);
    const { email, password } = credentials(body);
    this.limit(action, email, req);

    return { secure, email, password };
  }

  private checkAccountMutation(req: Request, action: 'change-password' | 'revoke-all') {
    const { secure } = this.checkMutation(req, 2048);
    const snapshot = this.currentSession(req);
    this.limit(action, snapshot.subject, req);

    return { secure, snapshot };
  }

  private checkSettingsRoute(req: RouteRequest, method: 'GET' | 'PUT', route: SettingsRoute): void {
    // Express also matches case/trailing-slash variants and can route HEAD to GET.
    const [path, query] = req.originalUrl.split('?', 2);

    if (req.method !== method || path !== `/api/v1/auth/${route}`) {
      return invalid(HttpStatus.NOT_FOUND, 'NOT_FOUND');
    }

    if (query !== undefined) {
      return invalid(HttpStatus.BAD_REQUEST, 'INVALID_INPUT');
    }
  }

  private checkSettingsMutation(req: RouteRequest, route: SettingsRoute): SessionSnapshot {
    this.checkSettingsRoute(req, 'PUT', route);
    this.checkMutation(req);
    const encoding = req.headers['content-encoding'];

    if (encoding !== undefined && encoding !== 'identity') {
      return invalid(HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'INVALID_CONTENT_TYPE');
    }

    return this.currentSession(req);
  }

  private currentSession(req: Request): SessionSnapshot {
    const snapshot = this.store.sessionForToken(tokenFrom(req) ?? '');

    if (!snapshot) {
      return invalid(HttpStatus.UNAUTHORIZED, 'UNAUTHORIZED');
    }

    return snapshot;
  }

  private limit(action: AuthAction, identity: string, req: Request): void {
    // Forwarded headers remain untrusted until infra supplies a qualified proxy contract.
    if (!this.store.rateLimit(action, identity, req.socket.remoteAddress ?? 'unknown')) {
      return invalid(HttpStatus.TOO_MANY_REQUESTS, 'RATE_LIMITED');
    }
  }

  private async safe<T>(action: () => T | Promise<T>): Promise<T> {
    try {
      return await action();
    } catch (error) {
      if (error instanceof HttpException) {
        throw error;
      }

      return invalid(HttpStatus.SERVICE_UNAVAILABLE, 'AUTH_UNAVAILABLE');
    }
  }

  private checkMutation(req: Request, maxBytes = 512): { secure: boolean } {
    const origin = originForRequest(req);
    const length = req.headers['content-length'];

    if (
      !/^application\/json(?:\s*;\s*charset=utf-8)?\s*$/i.test(String(req.headers['content-type'] ?? '')) ||
      typeof length !== 'string' ||
      !/^(0|[1-9][0-9]*)$/.test(length) ||
      Number(length) > maxBytes
    ) {
      return invalid(HttpStatus.UNSUPPORTED_MEDIA_TYPE, 'INVALID_CONTENT_TYPE');
    }

    return origin;
  }
}
