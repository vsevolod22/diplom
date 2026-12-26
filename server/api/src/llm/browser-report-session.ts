import { BadRequestException, ForbiddenException, UnauthorizedException } from '@nestjs/common';
import { originForRequest, tokenFrom } from '../auth/auth.controller.js';
import type { AuthStore } from '../auth/auth.store.js';
import type { Identity } from '../security/identity.js';
import { browserIdentity, type BrowserRequest, type BrowserScanLocalOrigin } from './browser-identity.js';

export type BrowserReportSession = ReturnType<typeof openBrowserReportSession>;

// Chat and translation have separate ingress parsers. Only the matching parser
// can attest to a mutation, after the caller and the origin have been checked.
export function openBrowserReportSession(
  auth: AuthStore,
  request: BrowserRequest,
  localOrigin: BrowserScanLocalOrigin,
  maxBusyMs: number,
  mutationParsed: (() => boolean) | null,
) {
  const base = browserIdentity(auth, request, false, localOrigin);

  if (mutationParsed) {
    originForRequest(request);

    if (!mutationParsed()) {
      throw new BadRequestException({ errorCode: 'LLM_INVALID_REQUEST' });
    }
  }

  const session = auth.sessionForToken(tokenFrom(request) ?? '');

  if (!session || session.subject !== base.subject) {
    throw new UnauthorizedException({ errorCode: 'UNAUTHORIZED' });
  }

  const identity: Identity = { subject: base.subject, scope: [...base.scope, 'scan:read'] };
  const guard = <T>(action: () => T, busyMs = maxBusyMs): T =>
    auth.guardSession(
      session,
      () => {
        const current = browserIdentity(auth, request, false, localOrigin);

        if (current.subject !== identity.subject) {
          throw new ForbiddenException({ errorCode: 'SCAN_ACCESS_DENIED' });
        }

        return action();
      },
      Math.min(busyMs, maxBusyMs),
    );

  return { identity, session, guard };
}
