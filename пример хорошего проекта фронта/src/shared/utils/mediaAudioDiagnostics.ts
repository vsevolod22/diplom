export interface AudioLevelMeter {
  setup: (stream: MediaStream) => Promise<void>;
  getLevel: () => number;
  disconnect: () => void;
}

export const createAudioLevelMeter = (): AudioLevelMeter => {
  let audioContext: AudioContext | null = null;
  let analyser: AnalyserNode | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let dataArray: Uint8Array | null = null;

  const setup = async (stream: MediaStream) => {
    try {
      const AudioContextConstructor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      audioContext = new AudioContextConstructor();
      analyser = audioContext.createAnalyser();
      source = audioContext.createMediaStreamSource(stream);

      source.connect(analyser);
      analyser.fftSize = 256;
      analyser.smoothingTimeConstant = 0.8;

      const bufferLength = analyser.frequencyBinCount;
      dataArray = new Uint8Array(bufferLength);

      console.log('🔊 AudioLevelMeter setup completed');
    } catch (error) {
      console.error('❌ AudioLevelMeter setup error:', error);
    }
  };

  const getLevel = () => {
    if (!analyser || !dataArray) return 0;

    analyser.getByteFrequencyData(dataArray as unknown as Uint8Array<ArrayBuffer>);

    let sum = 0;
    for (let i = 0; i < dataArray.length; i++) {
      sum += dataArray[i];
    }

    return sum / dataArray.length;
  };

  const disconnect = () => {
    if (source) {
      source.disconnect();
    }
    if (audioContext && audioContext.state !== 'closed') {
      audioContext.close();
    }
    audioContext = null;
    analyser = null;
    source = null;
    dataArray = null;
  };

  return { setup, getLevel, disconnect };
};

export const logAudioData = (stream: MediaStream) => {
  const audioTracks = stream.getAudioTracks();
  audioTracks.forEach((track, index) => {
    if (typeof MediaRecorder === 'undefined') return;

    const mediaRecorder = new MediaRecorder(stream);
    const chunks: Blob[] = [];

    mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        chunks.push(event.data);

        const reader = new FileReader();
        reader.onloadend = () => {
          const arrayBuffer = reader.result as ArrayBuffer;
          console.log(`🎵 [AUDIO DATA] Трек ${index + 1}:`, {
            trackId: track.id,
            dataSize: event.data.size,
            totalSize: chunks.reduce((sum, chunk) => sum + chunk.size, 0),
            hasData: arrayBuffer.byteLength > 0,
            firstBytes: new Uint8Array(arrayBuffer, 0, Math.min(20, arrayBuffer.byteLength)),
          });
        };
        reader.readAsArrayBuffer(event.data);
      }
    };

    mediaRecorder.start();
    setTimeout(() => mediaRecorder.stop(), 100);
  });
};
