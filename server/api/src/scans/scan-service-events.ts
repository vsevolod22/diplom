import type { ServerResponse } from 'node:http';
import type { ScanLedger } from '../ledger/ledger.js';
import type { Identity } from '../security/identity.js';
import type { ScanSessionGuard } from './browser-scan-session.js';
import {
  isTerminalScanState,
  SCAN_ERROR_FRAME,
  SCAN_HEARTBEAT_FRAME,
  SCAN_RETRY_FRAME,
  scanEventFrame,
  scanStreamHeaders,
} from './scan-event-format.js';

type ScanEventSource = {
  ledger: ScanLedger;
  identity: Identity;
  scanId: string;
  cursor: number;
};

// The service has checked ownership and reserved a slot. Each connection owns
// its cursor, disconnect listener and both timers until cleanup runs once.
export function streamScanEvents(
  { ledger, identity, scanId, cursor }: ScanEventSource,
  response: ServerResponse,
  guard: ScanSessionGuard,
  releaseSlot: () => void,
): void {
  let closed = false;
  let lastHeartbeat = Date.now();
  let timer: ReturnType<typeof setInterval> | undefined;
  let deadline: ReturnType<typeof setTimeout> | undefined;
  const cleanup = () => {
    if (closed) {
      return;
    }

    closed = true;

    if (timer) {
      clearInterval(timer);
    }

    if (deadline) {
      clearTimeout(deadline);
    }

    response.off('close', cleanup);
    releaseSlot();
  };
  const end = () => {
    cleanup();

    if (!response.destroyed) {
      response.end();
    }
  };
  const write = (chunk: string): boolean => {
    if (closed || response.destroyed) {
      cleanup();

      return false;
    }

    try {
      // Do not queue unbounded data for a slow reader. Reconnect will replay from ledger.
      if (!guard(() => response.write(chunk))) {
        end();

        return false;
      }

      return true;
    } catch {
      end();

      return false;
    }
  };
  const poll = () => {
    if (closed) {
      return;
    }

    try {
      // Idle streams must close after revocation too, without waiting for a new event.
      guard(() => undefined);
      const events = ledger.events(scanId, identity.subject, cursor);

      if (!events) {
        end();

        return;
      }

      for (const event of events) {
        if (!write(scanEventFrame(scanId, event))) {
          return;
        }

        cursor = event.id;

        if (isTerminalScanState(event.state)) {
          end();

          return;
        }
      }

      // A terminal transition may have committed after the last event read.
      // Drain full pages before checking the snapshot so the last event is not lost.
      if (
        events.length < 100 &&
        isTerminalScanState(ledger.state(scanId, identity.subject)) &&
        ledger.events(scanId, identity.subject, cursor)?.length === 0
      ) {
        end();

        return;
      }

      if (Date.now() - lastHeartbeat >= 15_000) {
        if (!write(SCAN_HEARTBEAT_FRAME)) {
          return;
        }

        lastHeartbeat = Date.now();
      }
    } catch {
      write(SCAN_ERROR_FRAME);
      end();
    }
  };
  response.on('close', cleanup);
  try {
    guard(() => response.writeHead(200, scanStreamHeaders()));

    if (!write(SCAN_RETRY_FRAME)) {
      return;
    }

    timer = setInterval(poll, 1000);
    deadline = setTimeout(end, 120_000);
    // Replay transitions committed between the ownership check and attachment.
    poll();
  } catch {
    end();
  }
}
