const VIDEO_CODEC_PREFERENCE_ORDER = ['video/vp8', 'video/h264', 'video/vp9'];

export const TARGET_VIDEO_FPS = 30;
export const VIDEO_STATS_INTERVAL_MS = 2000;

export const DEFAULT_ICE_SERVERS: RTCIceServer[] = [
  {
    urls: ['turn:81.17.154.44:3478?transport=udp'],
    username: 'turnuser',
    credential: 'turnpass123',
  },
  {
    urls: ['stun:stun.l.google.com:19302', 'stun:stun1.l.google.com:19302'],
  },
];

export const buildIceConfiguration = (
  iceServers?: RTCIceServer[],
  iceTransportPolicy: RTCIceTransportPolicy = 'all',
): RTCConfiguration => ({
  iceServers: iceServers && iceServers.length > 0 ? iceServers : DEFAULT_ICE_SERVERS,
  iceTransportPolicy,
});

export const isPeerActive = (peer: RTCPeerConnection | null) =>
  Boolean(peer && peer.connectionState !== 'closed' && peer.connectionState !== 'failed');

type CodecWithMimeType = {
  mimeType: string;
};

export const sortVideoCodecsByPreference = <T extends CodecWithMimeType>(codecs: readonly T[]): T[] =>
  [...codecs].sort((a, b) => {
    const aMime = a.mimeType.toLowerCase();
    const bMime = b.mimeType.toLowerCase();
    const aIndex = VIDEO_CODEC_PREFERENCE_ORDER.indexOf(aMime);
    const bIndex = VIDEO_CODEC_PREFERENCE_ORDER.indexOf(bMime);
    const aRank = aIndex === -1 ? VIDEO_CODEC_PREFERENCE_ORDER.length : aIndex;
    const bRank = bIndex === -1 ? VIDEO_CODEC_PREFERENCE_ORDER.length : bIndex;

    if (aRank !== bRank) return aRank - bRank;
    return aMime.localeCompare(bMime);
  });

export const getPreferredVideoCodecs = () => {
  const capabilities = RTCRtpSender.getCapabilities?.('video');
  if (!capabilities?.codecs?.length) return null;

  const codecs = capabilities.codecs;
  const isRtx = (codec: { mimeType: string }) => codec.mimeType.toLowerCase() === 'video/rtx';
  const rtxCodecs = codecs.filter(isRtx);
  const mainCodecs = codecs.filter((codec) => !isRtx(codec));
  const sortedMain = sortVideoCodecsByPreference(mainCodecs);

  return [...sortedMain, ...rtxCodecs] as typeof codecs;
};
