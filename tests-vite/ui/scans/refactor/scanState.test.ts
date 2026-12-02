import { expect, it } from 'vitest';
import { isActiveScanState, isTerminalScanState } from '@/features/scan-status/state';

it.each([
  { state: 'queued', active: true, terminal: false },
  { state: 'running', active: true, terminal: false },
  { state: 'cancelling', active: true, terminal: false },
  { state: 'completed', active: false, terminal: true },
  { state: 'partial', active: false, terminal: true },
  { state: 'failed', active: false, terminal: true },
  { state: 'cancelled', active: false, terminal: true },
] satisfies { state: Parameters<typeof isActiveScanState>[0]; active: boolean; terminal: boolean }[])(
  'classifies $state as active=$active and terminal=$terminal',
  ({ state, active, terminal }) => {
    expect(isActiveScanState(state)).toBe(active);
    expect(isTerminalScanState(state)).toBe(terminal);
  },
);
