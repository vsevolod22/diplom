export const SCAN_RETRY_FRAME = 'retry: 2000\n\n';
export const SCAN_HEARTBEAT_FRAME = ': heartbeat\n\n';
export const SCAN_ERROR_FRAME = 'event: error\ndata: {"errorCode":"SCANNER_UNAVAILABLE"}\n\n';

export function scanStreamHeaders() {
  return {
    'Content-Type': 'text/event-stream; charset=utf-8',
    'Cache-Control': 'no-store',
    Connection: 'keep-alive',
    'X-Accel-Buffering': 'no',
  };
}

export function scanEventFrame(scanId: string, event: { id: number; state: string }) {
  return `id: ${event.id}\nevent: scan\ndata: ${JSON.stringify({ scanId, state: event.state, percent: null })}\n\n`;
}

export function isTerminalScanState(state: string | undefined): boolean {
  return ['completed', 'partial', 'failed', 'cancelled'].includes(state ?? '');
}
