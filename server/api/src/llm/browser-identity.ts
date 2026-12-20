import {
  ForbiddenException,
  HttpException,
  HttpStatus,
  Inject,
  Injectable,
  Optional,
  UnauthorizedException,
} from '@nestjs/common';
import { AuthStore } from '../auth/auth.store.js';
import { originForRequest, tokenFrom } from '../auth/auth.controller.js';
import type { Identity } from '../security/identity.js';

export type BrowserRequest = {
  headers: Record<string, string | string[] | undefined>;
  socket: { remoteAddress?: string };
};

export type BrowserScanLocalOrigin = 'http://127.0.0.1:8080' | 'http://127.0.0.1:8081';
// Composition authority only: never populated from request data or environment.
export const BROWSER_SCAN_LOCAL_ORIGIN = Symbol('BROWSER_SCAN_LOCAL_ORIGIN');

// Only the public application can opt in. Never infer enrollment from request
// headers, an email address, or the loopback development switch.
function registeredAccountAccess(localOrigin: BrowserScanLocalOrigin): boolean {
  const origin = process.env.SCAN_BROWSER_REGISTERED_ORIGIN;

  return (
    localOrigin === 'http://127.0.0.1:8081' &&
    process.env.SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS === 'false' &&
    process.env.AUTH_ALLOW_INSECURE_LOCAL_HTTP === 'false' &&
    origin !== undefined &&
    origin === process.env.AUTH_ORIGIN &&
    origin.startsWith('https://') &&
    URL.canParse(origin) &&
    new URL(origin).origin === origin
  );
}

// Shared cookie bridge: private JWT scopes and existing browser gates remain independent.
export function browserIdentity(
  store: AuthStore,
  req: BrowserRequest,
  mutation = false,
  localOrigin: BrowserScanLocalOrigin = 'http://127.0.0.1:8080',
): Identity {
  if (localOrigin !== 'http://127.0.0.1:8080' && localOrigin !== 'http://127.0.0.1:8081') {
    throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DISABLED' });
  }

  const localDemoRequested = process.env.SCAN_BROWSER_ALLOW_ALL_LOCAL_ACCOUNTS === 'true';
  const localDemo =
    localDemoRequested &&
    process.env.AUTH_ALLOW_INSECURE_LOCAL_HTTP === 'true' &&
    process.env.AUTH_ORIGIN === localOrigin;
  const allowed = process.env.SCAN_BROWSER_ALLOWED_USER_IDS;
  const registered = registeredAccountAccess(localOrigin);

  if ((localDemoRequested && !localDemo) || (!localDemo && !registered && !allowed)) {
    throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DISABLED' });
  }

  if (req.headers.authorization || req.headers['sec-fetch-site'] === 'cross-site') {
    throw new ForbiddenException({ errorCode: 'INVALID_BROWSER_REQUEST' });
  }

  const user = store.userForToken(tokenFrom(req) ?? '');

  if (!user) {
    throw new UnauthorizedException({ errorCode: 'UNAUTHORIZED' });
  }

  if (
    !localDemo &&
    !registered &&
    !allowed
      ?.split(',')
      .map((id) => id.trim())
      .includes(user.id)
  ) {
    throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DENIED' });
  }

  if (mutation) {
    originForRequest(req);
    const length = req.headers['content-length'];

    if (
      !/^application\/json(?:\s*;\s*charset=utf-8)?\s*$/i.test(String(req.headers['content-type'] ?? '')) ||
      typeof length !== 'string' ||
      !/^(0|[1-9][0-9]*)$/.test(length) ||
      Number(length) > 1024
    ) {
      throw new HttpException({ errorCode: 'INVALID_CONTENT_TYPE' }, HttpStatus.UNSUPPORTED_MEDIA_TYPE);
    }
  }

  return { subject: user.id, scope: ['scan:create', 'scan:list', 'scan:cancel'] };
}

@Injectable()
export class BrowserIdentity {
  constructor(
    @Inject(AuthStore) private readonly store: AuthStore,
    @Optional()
    @Inject(BROWSER_SCAN_LOCAL_ORIGIN)
    private readonly localOrigin: BrowserScanLocalOrigin = 'http://127.0.0.1:8080',
  ) {}
  resolve(req: BrowserRequest, mutation = false): Identity {
    const identity = browserIdentity(this.store, req, mutation, this.localOrigin);

    return { subject: identity.subject, scope: [...identity.scope, 'scan:read'] };
  }
}
