import { request as httpRequest } from 'node:http';
import { checkServerIdentity, connect as tlsConnect, type TLSSocket } from 'node:tls';
import type { PaidAttempt } from './paid-transport-attempt.js';

type Route = {
  host: string;
  gateway: string;
  connectMs: number;
  tlsMs: number;
  singleConnect: boolean;
};

// Only these two fixed routes are exported. CONNECT, SNI, certificate checks and
// the authenticated POST all use the same host, independent of the caller's URL.
export const OPENAI_TUNNEL = fixedTunnel({
  host: 'api.openai.com',
  gateway: 'openai-egress',
  connectMs: 5000,
  tlsMs: 10_000,
  singleConnect: false,
});
export const MODULEAPI_TUNNEL = fixedTunnel({
  host: 'moduleapi.pro',
  gateway: 'moduleapi-egress',
  // The gateway allows sequential 5 s DNS and 5 s TCP phases before CONNECT.
  connectMs: 12_000,
  tlsMs: 15_000,
  singleConnect: true,
});

function fixedTunnel({ host, gateway, connectMs, tlsMs, singleConnect }: Route) {
  function open(attempt: PaidAttempt, dispatch: (secure: TLSSocket) => void) {
    if (!attempt.start(connectMs)) {
      return;
    }

    const { fail } = attempt;
    try {
      const tunnel = httpRequest({
        hostname: gateway,
        port: 8080,
        method: 'CONNECT',
        path: `${host}:443`,
        headers: { host: `${host}:443` },
        agent: false,
        maxHeaderSize: 8192,
      });
      attempt.connect(tunnel, (response, socket, head) => {
        if ((singleConnect && attempt.phase !== 'connect') || response.statusCode !== 200 || head.length) {
          fail('rejected', 'connect');

          return;
        }

        attempt.phase = 'tls';
        attempt.timeout(tlsMs, 'tls');
        socket.setTimeout(0);
        try {
          const secure = tlsConnect({
            socket,
            servername: host,
            rejectUnauthorized: true,
            checkServerIdentity,
            minVersion: 'TLSv1.2',
            ALPNProtocols: ['http/1.1'],
          });
          attempt.waitForTls(secure, () => {
            // Verify identity explicitly even on a preconnected socket.
            if (
              !secure.authorized ||
              checkServerIdentity(host, secure.getPeerCertificate()) ||
              (secure.alpnProtocol && secure.alpnProtocol !== 'http/1.1')
            ) {
              fail('rejected', 'tls');

              return;
            }

            attempt.enterGuard(secure);
            dispatch(secure);
          });
        } catch {
          fail();
        }
      });
    } catch {
      fail();
    }
  }

  return Object.freeze({ host, path: '/v1/chat/completions', tlsMs, open });
}
