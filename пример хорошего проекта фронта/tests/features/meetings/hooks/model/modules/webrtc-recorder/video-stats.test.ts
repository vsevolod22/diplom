import {
  calculateVideoSenderRates,
  formatIceAddress,
  selectPreferredIceCandidatePair,
  type IceReport,
} from '@/features/meetings/media/model/webrtc-recorder/video-stats';

describe('webrtc-recorder video stats helpers', () => {
  it('formatIceAddress composes ip:port safely', () => {
    expect(formatIceAddress()).toBeNull();
    expect(formatIceAddress('10.0.0.1')).toBe('10.0.0.1');
    expect(formatIceAddress(undefined, 5349)).toBe('5349');
    expect(formatIceAddress('10.0.0.1', 5349)).toBe('10.0.0.1:5349');
  });

  it('selectPreferredIceCandidatePair uses transport.selectedCandidatePairId first', () => {
    const reports: IceReport[] = [
      {
        id: 'transport-1',
        type: 'transport',
        selectedCandidatePairId: 'pair-2',
      },
      {
        id: 'pair-1',
        type: 'candidate-pair',
        state: 'succeeded',
      },
      {
        id: 'pair-2',
        type: 'candidate-pair',
        state: 'succeeded',
      },
    ];

    const result = selectPreferredIceCandidatePair(reports);

    expect(result.selectedPair?.id).toBe('pair-2');
    expect(result.transport?.id).toBe('transport-1');
  });

  it('selectPreferredIceCandidatePair falls back to nominated succeeded pair', () => {
    const reports: IceReport[] = [
      {
        id: 'pair-1',
        type: 'candidate-pair',
        state: 'succeeded',
      },
      {
        id: 'pair-2',
        type: 'candidate-pair',
        state: 'succeeded',
        nominated: true,
      },
    ];

    const result = selectPreferredIceCandidatePair(reports);

    expect(result.selectedPair?.id).toBe('pair-2');
  });

  it('calculateVideoSenderRates computes fps and bitrate deltas', () => {
    const previous = {
      timestamp: 1000,
      framesEncoded: 30,
      bytesSent: 100_000,
    };

    const current = {
      timestamp: 2000,
      framesEncoded: 60,
      bytesSent: 220_000,
    };

    const result = calculateVideoSenderRates(current, previous);

    expect(result.fpsCalculated).toBe(30);
    expect(Math.round(result.bitrateKbps ?? 0)).toBe(960);
    expect(result.snapshot).toEqual(current);
  });
});
