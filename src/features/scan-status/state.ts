import type { ScanStatus } from '@/shared/api/scans/scanTransport';

export function isActiveScanState(state: ScanStatus['state']): boolean {
  return state === 'queued' || state === 'running' || state === 'cancelling';
}

export function isTerminalScanState(state: ScanStatus['state']): boolean {
  return state === 'completed' || state === 'partial' || state === 'failed' || state === 'cancelled';
}
