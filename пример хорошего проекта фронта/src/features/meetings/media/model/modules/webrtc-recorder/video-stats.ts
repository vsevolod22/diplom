export type VideoStatsSnapshot = {
  timestamp: number;
  framesEncoded?: number;
  framesSent?: number;
  bytesSent?: number;
};

export type IceReport = {
  id: string;
  type: string;
  selected?: boolean;
  nominated?: boolean;
  state?: string;
  localCandidateId?: string;
  remoteCandidateId?: string;
  selectedCandidatePairId?: string;
  [key: string]: unknown;
};

export type SelectedIcePairResult = {
  selectedPair: IceReport | null;
  transport: IceReport | null;
  byId: Map<string, IceReport>;
};

export const formatIceAddress = (ip?: string, port?: number) => {
  if (!ip && !port) return null;
  if (ip && port) return `${ip}:${port}`;
  return ip ?? String(port);
};

export const selectPreferredIceCandidatePair = (reports: readonly IceReport[]): SelectedIcePairResult => {
  const byId = new Map<string, IceReport>();
  for (const report of reports) {
    byId.set(report.id, report);
  }

  const transport = reports.find((report) => report.type === 'transport') ?? null;

  let selectedPair: IceReport | null = null;

  if (transport?.selectedCandidatePairId) {
    const pair = byId.get(transport.selectedCandidatePairId);
    if (pair?.type === 'candidate-pair') {
      selectedPair = pair;
    }
  }

  if (!selectedPair) {
    selectedPair = reports.find((report) => report.type === 'candidate-pair' && report.selected === true) ?? null;
  }

  if (!selectedPair) {
    const candidatePairs = reports.filter(
      (report) => report.type === 'candidate-pair' && report.state === 'succeeded',
    );

    for (const pair of candidatePairs) {
      if (!selectedPair) {
        selectedPair = pair;
        continue;
      }

      if (pair.nominated && !selectedPair.nominated) {
        selectedPair = pair;
      }
    }
  }

  return {
    selectedPair,
    transport,
    byId,
  };
};

type VideoRateInput = {
  timestamp: number;
  framesEncoded?: number;
  framesSent?: number;
  bytesSent?: number;
};

export type CalculatedVideoRates = {
  fpsCalculated: number | null;
  bitrateKbps: number | null;
  snapshot: VideoStatsSnapshot;
};

export const calculateVideoSenderRates = (
  current: VideoRateInput,
  previous?: VideoStatsSnapshot,
): CalculatedVideoRates => {
  const frameCounter = current.framesEncoded ?? current.framesSent;
  const previousFrameCounter = previous?.framesEncoded ?? previous?.framesSent;

  let fpsCalculated: number | null = null;
  let bitrateKbps: number | null = null;

  if (previous && frameCounter !== undefined && previousFrameCounter !== undefined) {
    const deltaFrames = frameCounter - previousFrameCounter;
    const deltaMs = current.timestamp - previous.timestamp;

    if (deltaMs > 0 && deltaFrames >= 0) {
      fpsCalculated = deltaFrames / (deltaMs / 1000);
    }
  }

  if (previous && current.bytesSent !== undefined && previous.bytesSent !== undefined) {
    const deltaBytes = current.bytesSent - previous.bytesSent;
    const deltaMs = current.timestamp - previous.timestamp;

    if (deltaMs > 0 && deltaBytes >= 0) {
      bitrateKbps = (deltaBytes * 8) / (deltaMs / 1000) / 1000;
    }
  }

  return {
    fpsCalculated,
    bitrateKbps,
    snapshot: {
      timestamp: current.timestamp,
      framesEncoded: current.framesEncoded,
      framesSent: current.framesSent,
      bytesSent: current.bytesSent,
    },
  };
};
