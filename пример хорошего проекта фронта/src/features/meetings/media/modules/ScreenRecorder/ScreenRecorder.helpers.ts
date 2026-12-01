const MEDIA_RECORDER_DEBUG = false;

const debugRecorderLog = (...args: unknown[]) => {
  if (MEDIA_RECORDER_DEBUG) {
    console.info(...args);
  }
};

const hasTrackableMediaStream = (
  stream: MediaStream | MediaSource | Blob | null | undefined,
): stream is MediaStream => stream instanceof MediaStream && stream.getTracks().length > 0;

const logRecorderStreamTracks = (stream: MediaStream): void => {
  debugRecorderLog('[Recorder] Final stream tracks:', {
    video: stream.getVideoTracks().map((track) => ({
      id: track.id,
      label: track.label,
      readyState: track.readyState,
      enabled: track.enabled,
      muted: track.muted,
    })),
    audio: stream.getAudioTracks().map((track) => ({
      id: track.id,
      label: track.label,
      readyState: track.readyState,
      enabled: track.enabled,
      muted: track.muted,
    })),
  });
};

const reportRecorderAudioTracks = (stream: MediaStream): void => {
  const audioLabels = stream.getAudioTracks().map((track) => track.label);
  if (!audioLabels.includes('System Audio') && !audioLabels.length) {
    console.warn('[Recorder] Нет аудиотреков в финальном потоке');
    return;
  }

  debugRecorderLog('[Recorder] Аудиотреки отправляются:', audioLabels);
};

export { hasTrackableMediaStream, logRecorderStreamTracks, reportRecorderAudioTracks };
