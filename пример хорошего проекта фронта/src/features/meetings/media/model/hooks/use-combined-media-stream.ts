import { useRef, useCallback, useState, useEffect } from 'react';

interface UseCombinedMediaStreamOptions {
  enableMicrophone?: boolean;
  microphoneDeviceId?: string;
  enableMixing?: boolean;
}

/**
 * Хук для объединения потоков: экран (с системным аудио) + микрофон
 */
export const useCombinedMediaStream = ({
  enableMicrophone = false,
  microphoneDeviceId,
  enableMixing = true,
}: UseCombinedMediaStreamOptions = {}) => {
  const [microphoneStream, setMicrophoneStream] = useState<MediaStream | null>(null);
  const [isMicrophoneEnabled, setIsMicrophoneEnabled] = useState(enableMicrophone);
  const micStreamRef = useRef<MediaStream | null>(null);
  const mixContextRef = useRef<{
    audioContext: AudioContext | null;
    destination: MediaStreamAudioDestinationNode | null;
  }>({
    audioContext: null,
    destination: null,
  });
  const micMeterRef = useRef<{
    audioContext: AudioContext | null;
    analyser: AnalyserNode | null;
    source: MediaStreamAudioSourceNode | null;
    dataArray: Uint8Array<ArrayBuffer> | null;
    intervalId: number | null;
    silenceCounter: number;
    logCount: number;
  }>({
    audioContext: null,
    analyser: null,
    source: null,
    dataArray: null,
    intervalId: null,
    silenceCounter: 0,
    logCount: 0,
  });

  const stopMicMeter = useCallback(() => {
    const meter = micMeterRef.current;
    if (meter.intervalId) {
      clearInterval(meter.intervalId);
      meter.intervalId = null;
    }
    if (meter.source) {
      meter.source.disconnect();
      meter.source = null;
    }
    if (meter.audioContext && meter.audioContext.state !== 'closed') {
      meter.audioContext.close();
    }
    meter.audioContext = null;
    meter.analyser = null;
    meter.dataArray = null;
    meter.silenceCounter = 0;
    meter.logCount = 0;
  }, []);

  const stopMixContext = useCallback(() => {
    const mix = mixContextRef.current;
    if (mix.audioContext && mix.audioContext.state !== 'closed') {
      mix.audioContext.close();
    }
    mix.audioContext = null;
    mix.destination = null;
  }, []);

  // Запуск захвата микрофона
  const startMicrophone = useCallback(async () => {
    try {
      console.log('🎤 Запуск захвата микрофона...');
      const audioConstraints = microphoneDeviceId
        ? {
            deviceId: { exact: microphoneDeviceId },
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          }
        : {
            echoCancellation: true,
            noiseSuppression: true,
            autoGainControl: true,
          };
      console.log('🎯 Параметры микрофона:', audioConstraints);
      const stream = await navigator.mediaDevices.getUserMedia({ audio: audioConstraints });
      micStreamRef.current = stream;
      setMicrophoneStream(stream);
      setIsMicrophoneEnabled(true);
      console.log(
        '✅ Микрофон захвачен, треки:',
        stream.getTracks().map((track) => ({
          id: track.id,
          label: track.label,
          readyState: track.readyState,
          enabled: track.enabled,
          muted: track.muted,
        })),
      );

      // Настройка мониторинга уровня микрофона
      try {
        const AudioContextConstructor =
          window.AudioContext ||
          (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
        const audioContext = new AudioContextConstructor();
        const analyser = audioContext.createAnalyser();
        analyser.fftSize = 256;
        analyser.smoothingTimeConstant = 0.8;
        const source = audioContext.createMediaStreamSource(stream);
        source.connect(analyser);
        const dataArray: Uint8Array<ArrayBuffer> = new Uint8Array(analyser.frequencyBinCount);

        micMeterRef.current = {
          audioContext,
          analyser,
          source,
          dataArray,
          logCount: 0,
          intervalId: window.setInterval(() => {
            const meter = micMeterRef.current;
            if (!meter.analyser || !meter.dataArray) return;
            meter.analyser.getByteFrequencyData(meter.dataArray);

            let sum = 0;
            let peak = 0;
            for (let i = 0; i < meter.dataArray.length; i++) {
              const value = meter.dataArray[i];
              sum += value;
              peak = Math.max(peak, value);
            }
            const avg = sum / meter.dataArray.length;
            const isSilent = avg < 5;
            meter.silenceCounter = isSilent ? meter.silenceCounter + 1 : 0;

            const count = meter.logCount++;
            if (count % 100 === 0) {
              console.log('🎤 [MIC] Уровень звука', {
                avg: Number(avg.toFixed(1)),
                peak,
                silent: isSilent,
                consecutiveSilent: meter.silenceCounter,
              });
            }

            if (meter.silenceCounter >= 5) {
              console.warn('⚠️ [MIC] Длительная тишина — проверьте, приходит ли сигнал с микрофона');
            }
          }, 1000),
          silenceCounter: 0,
        };
      } catch (meterError) {
        console.warn('⚠️ Не удалось запустить мониторинг уровня микрофона', meterError);
      }

      return stream;
    } catch (error) {
      console.error('❌ Ошибка захвата микрофона:', error);
      throw error;
    }
  }, [microphoneDeviceId]);

  // Остановка захвата микрофона
  const stopMicrophone = useCallback(() => {
    if (micStreamRef.current) {
      console.log('🛑 Остановка микрофона');
      micStreamRef.current.getTracks().forEach((track) => track.stop());
      micStreamRef.current = null;
      setMicrophoneStream(null);
      setIsMicrophoneEnabled(false);
    }
    stopMicMeter();
    stopMixContext();
  }, [stopMicMeter, stopMixContext]);

  // Объединение потоков: screenStream + microphone
  const combineStreams = useCallback(
    (screenStream: MediaStream): MediaStream => {
      const micStream = micStreamRef.current ?? microphoneStream;
      const hasMic = isMicrophoneEnabled && micStream && micStream.getAudioTracks().length > 0;
      const hasSystemAudio = screenStream.getAudioTracks().length > 0;

      const buildWithoutMixing = () => {
        const combined = new MediaStream();
        screenStream.getVideoTracks().forEach((track) => combined.addTrack(track));
        screenStream.getAudioTracks().forEach((track) => combined.addTrack(track));
        micStream?.getAudioTracks().forEach((track) => combined.addTrack(track));
        return combined;
      };

      if (!hasMic) {
        console.log('📺 Используем только экранный поток (микрофон недоступен)');
        return screenStream.clone();
      }

      if (!enableMixing) {
        console.warn('⚠️ Микширование отключено, возвращаем раздельные аудиотреки');
        return buildWithoutMixing();
      }

      console.log('🔀 Объединение потоков: экран + микрофон (микс в один трек)', {
        screenAudio: screenStream.getAudioTracks().length,
        micAudio: micStream?.getAudioTracks().length ?? 0,
        video: screenStream.getVideoTracks().length,
      });

      const AudioContextConstructor =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioContextConstructor) {
        console.warn('⚠️ AudioContext недоступен, возвращаем раздельные аудиотреки');
        return buildWithoutMixing();
      }

      if (!hasSystemAudio && !hasMic) {
        console.warn('⚠️ Нет аудио треков для микширования, возвращаем оригинальный поток');
        return screenStream.clone();
      }

      // Закрываем старый микшер, если был
      stopMixContext();

      // Микшируем аудио в один трек через AudioContext
      try {
        const audioContext = new AudioContextConstructor();
        const destination = audioContext.createMediaStreamDestination();
        mixContextRef.current = { audioContext, destination };

        const mixTrack = (track: MediaStreamTrack, label: string) => {
          console.log('➕ Добавляем аудио в микс:', label || track.label);
          const source = audioContext.createMediaStreamSource(new MediaStream([track]));
          source.connect(destination);
        };

        screenStream.getAudioTracks().forEach((track) => mixTrack(track, 'system'));
        micStream?.getAudioTracks().forEach((track) => mixTrack(track, 'microphone'));

        const mixedAudioTrack = destination.stream.getAudioTracks()[0];

        const combinedStream = new MediaStream();
        screenStream.getVideoTracks().forEach((track) => {
          console.log('➕ Добавляем видео трек:', track.label);
          combinedStream.addTrack(track);
        });

        if (mixedAudioTrack) {
          console.log('✅ Единый аудио трек создан:', mixedAudioTrack.label || 'mixed');
          combinedStream.addTrack(mixedAudioTrack);
        } else {
          console.warn('⚠️ Не удалось создать смешанный аудио трек');
        }

        console.log(
          '✅ Объединенный поток создан. Треки:',
          combinedStream.getTracks().map((track) => ({
            kind: track.kind,
            label: track.label,
            readyState: track.readyState,
            enabled: track.enabled,
            muted: track.muted,
          })),
        );
        return combinedStream;
      } catch (error) {
        console.error('❌ Ошибка микширования аудио, возвращаем раздельные треки', error);
        stopMixContext();
        return buildWithoutMixing();
      }
    },
    [enableMixing, isMicrophoneEnabled, microphoneStream, stopMixContext],
  );

  // Cleanup при размонтировании
  useEffect(() => {
    return () => {
      stopMicrophone();
      stopMixContext();
    };
  }, [stopMicrophone, stopMixContext]);

  return {
    microphoneStream,
    isMicrophoneEnabled,
    startMicrophone,
    stopMicrophone,
    combineStreams,
  };
};
