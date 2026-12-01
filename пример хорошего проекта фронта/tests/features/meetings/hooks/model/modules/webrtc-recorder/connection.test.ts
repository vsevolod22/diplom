import {
  buildIceConfiguration,
  isPeerActive,
  sortVideoCodecsByPreference,
} from '@/features/meetings/media/model/webrtc-recorder/connection';

describe('webrtc-recorder connection helpers', () => {
  it('buildIceConfiguration falls back to default ICE servers', () => {
    const configuration = buildIceConfiguration(undefined, 'relay');

    expect(configuration.iceTransportPolicy).toBe('relay');
    expect(Array.isArray(configuration.iceServers)).toBe(true);
    expect((configuration.iceServers ?? []).length).toBeGreaterThan(0);
  });

  it('buildIceConfiguration keeps custom ICE servers', () => {
    const customServers: RTCIceServer[] = [{ urls: ['stun:example.com:3478'] }];
    const configuration = buildIceConfiguration(customServers, 'all');

    expect(configuration.iceServers).toEqual(customServers);
  });

  it('sortVideoCodecsByPreference prioritizes vp8/h264/vp9 and keeps rtx last when unknown', () => {
    const sorted = sortVideoCodecsByPreference([
      { mimeType: 'video/rtx' },
      { mimeType: 'video/vp9' },
      { mimeType: 'video/H264' },
      { mimeType: 'video/vp8' },
      { mimeType: 'video/av1' },
    ]);

    expect(sorted.map((codec) => codec.mimeType.toLowerCase())).toEqual([
      'video/vp8',
      'video/h264',
      'video/vp9',
      'video/av1',
      'video/rtx',
    ]);
  });

  it('isPeerActive returns true only for non-terminal states', () => {
    const activePeer = { connectionState: 'connected' } as RTCPeerConnection;
    const closedPeer = { connectionState: 'closed' } as RTCPeerConnection;

    expect(isPeerActive(activePeer)).toBe(true);
    expect(isPeerActive(closedPeer)).toBe(false);
    expect(isPeerActive(null)).toBe(false);
  });
});
