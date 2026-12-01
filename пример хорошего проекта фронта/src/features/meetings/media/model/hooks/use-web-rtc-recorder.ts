import { useRef, useCallback, useState, useEffect } from 'react';
import i18n from '@/shared/config/i18n/i18n';
import { useMutation } from '@tanstack/react-query';
import { kubbAuthRequestClient } from '@/shared/api/request-client';
import { createAudioLevelMeter, logAudioData, AudioLevelMeter } from '@/shared/utils/mediaAudioDiagnostics';
import {
  TARGET_VIDEO_FPS,
  VIDEO_STATS_INTERVAL_MS,
  buildIceConfiguration,
  getPreferredVideoCodecs,
  isPeerActive,
} from '../modules/webrtc-recorder/connection';
import {
  type IceReport,
  type VideoStatsSnapshot,
  calculateVideoSenderRates,
  formatIceAddress,
  selectPreferredIceCandidatePair,
} from '../modules/webrtc-recorder/video-stats';

const MEDIA_RECORDER_DEBUG = false;

const debugRecorderLog = (...args: unknown[]) => {
  if (MEDIA_RECORDER_DEBUG) {
    console.info(...args);
  }
};

interface UseWebRTCRecorderOptions {
  meetingId?: string;
  onError?: (error: string) => void;
  iceServers?: RTCIceServer[];
  iceTransportPolicy?: RTCIceTransportPolicy;
  debug?: boolean;
}

type ExtendedOutboundVideoStats = RTCOutboundRtpStreamStats & {
  framesPerSecond?: number;
  frameWidth?: number;
  frameHeight?: number;
  qualityLimitationReason?: string;
  qualityLimitationDurations?: Record<string, number>;
  encoderImplementation?: string;
  framesSent?: number;
};

type WebRtcOfferBody = {
  type: string;
  sdp: string;
};

type WebRtcCandidateBody = {
  candidate: string;
  sdpMid: string;
  sdpMLineIndex: number;
};

type WebRtcOfferResponse = {
  conn_id: string;
  answer?: {
    type: string;
    sdp: string;
  };
};

export const useWebRTCRecorder = ({
  meetingId,
  onError,
  iceServers,
  iceTransportPolicy,
  debug = false,
}: UseWebRTCRecorderOptions = {}) => {
  const [isConnected, setIsConnected] = useState(false);
  const [connectionId, setConnectionId] = useState<string | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const audioLevelMeterRef = useRef<AudioLevelMeter | null>(null);
  const audioTestIntervalRef = useRef<NodeJS.Timeout | null>(null);
  const videoStatsIntervalRef = useRef<ReturnType<typeof setInterval> | null>(null);
  const lastVideoStatsRef = useRef<Map<string, VideoStatsSnapshot>>(new Map());
  const videoSendersRef = useRef<Array<{ sender: RTCRtpSender; key: string; label: string }>>([]);
  const audioLevelLogCounterRef = useRef(0);

  // Мутации для WebRTC API
  const offerMutation = useMutation({
    mutationFn: async ({ query, body }: { query: Record<string, string>; body: WebRtcOfferBody }) => {
      const response = await kubbAuthRequestClient<WebRtcOfferResponse>({
        method: 'POST',
        url: '/api/v1/meeting/webrtc/offer/',
        params: query,
        data: body,
      });

      return response.data;
    },
  });
  const candidateMutation = useMutation({
    mutationFn: async ({ connId, body }: { connId: string; body: WebRtcCandidateBody }) => {
      const response = await kubbAuthRequestClient({
        method: 'POST',
        url: '/api/v1/meeting/webrtc/candidate/',
        params: {
          conn_id: connId,
        },
        data: body,
      });

      return response.data;
    },
  });
  const deleteMutation = useMutation({
    mutationFn: async ({ connId }: { connId: string }) => {
      const response = await kubbAuthRequestClient({
        method: 'DELETE',
        url: `/api/v1/meeting/webrtc/${encodeURIComponent(connId)}/`,
      });

      return response.data;
    },
  });

  // Функция для получения аудиопотока с правильными настройками
  const getAudioStream = useCallback(async (): Promise<MediaStream> => {
    try {
      debugRecorderLog('🎤 [AUDIO] Запрашиваем аудио с микрофона...');

      // КРИТИЧЕСКИ ВАЖНЫЕ НАСТРОЙКИ ДЛЯ СЫРОГО АУДИО:
      const audioConstraints: MediaTrackConstraints = {
        // 1. Формат данных
        channelCount: 1, // Моно (1 канал)
        sampleRate: 48000, // 48kHz - стандарт WebRTC
        sampleSize: 16, // 16-bit PCM

        // 2. ОТКЛЮЧАЕМ всю обработку звука браузером!
        echoCancellation: false, // Эхоподавление - ВЫКЛ
        noiseSuppression: false, // Подавление шума - ВЫКЛ
        autoGainControl: false, // Авторегулировка громкости - ВЫКЛ

        // 3. Указываем тип устройства (опционально)
        deviceId: 'default', // Используем устройство по умолчанию
      };

      debugRecorderLog('🎯 [AUDIO] Audio constraints:', audioConstraints);

      // Запрашиваем доступ к микрофону
      const stream = await navigator.mediaDevices.getUserMedia({
        audio: audioConstraints,
        video: false, // Только аудио
      });

      debugRecorderLog('✅ [AUDIO] Аудиопоток получен!');

      // Анализируем полученный поток
      const audioTracks = stream.getAudioTracks();
      debugRecorderLog(`🔊 [AUDIO] Найдено ${audioTracks.length} аудио треков:`);

      audioTracks.forEach((track, index) => {
        debugRecorderLog(`  🎵 Трек ${index + 1}:`, {
          label: track.label || 'Без названия',
          id: track.id,
          enabled: track.enabled,
          muted: track.muted,
          readyState: track.readyState,
        });

        // Получаем фактические настройки
        const settings = track.getSettings();
        debugRecorderLog(`  ⚙️  Фактические настройки трека ${index + 1}:`, {
          channelCount: settings.channelCount,
          sampleRate: settings.sampleRate,
          sampleSize: settings.sampleSize,
          echoCancellation: settings.echoCancellation,
          noiseSuppression: settings.noiseSuppression,
          autoGainControl: settings.autoGainControl,
          deviceId: settings.deviceId,
          groupId: settings.groupId,
        });

        // Проверяем, что настройки соответствуют нашим требованиям
        if (settings.echoCancellation !== false) {
          console.warn('⚠️ [AUDIO] echoCancellation не отключен!');
        }
        if (settings.noiseSuppression !== false) {
          console.warn('⚠️ [AUDIO] noiseSuppression не отключен!');
        }
        if (settings.autoGainControl !== false) {
          console.warn('⚠️ [AUDIO] autoGainControl не отключен!');
        }
        if (settings.sampleSize !== 16) {
          console.warn(`⚠️ [AUDIO] sampleSize: ${settings.sampleSize} (ожидалось 16)`);
        }
        if (settings.sampleRate !== 48000) {
          console.warn(`⚠️ [AUDIO] sampleRate: ${settings.sampleRate} (ожидалось 48000)`);
        }
      });

      if (debug) {
        // Создаем анализатор уровня звука
        audioLevelMeterRef.current = createAudioLevelMeter();
        await audioLevelMeterRef.current.setup(stream);

        // Запускаем мониторинг уровня звука
        startAudioLevelMonitoring(stream);
      }

      return stream;
    } catch (error) {
      console.error('❌ [AUDIO] Ошибка получения аудиопотока:', error);
      const message = error instanceof Error ? error.message : String(error);
      throw new Error(`Не удалось получить доступ к микрофону: ${message}`);
    }
  }, [debug]);

  // Мониторинг уровня звука
  const startAudioLevelMonitoring = (stream: MediaStream) => {
    if (audioTestIntervalRef.current) {
      clearInterval(audioTestIntervalRef.current);
    }

    let silenceCounter = 0;
    let maxLevel = 0;

    audioTestIntervalRef.current = setInterval(() => {
      if (audioLevelMeterRef.current) {
        const level = audioLevelMeterRef.current.getLevel();
        maxLevel = Math.max(maxLevel, level);

        // Уровень от 0 до 255 (от AnalyserNode)
        const logCount = audioLevelLogCounterRef.current++;
        if (logCount % 100 === 0) {
          debugRecorderLog(`🔊 [AUDIO LEVEL] Текущий: ${level.toFixed(1)}, Максимальный: ${maxLevel.toFixed(1)}`);
        }

        if (level < 10) {
          silenceCounter++;
          if (silenceCounter > 5) {
            console.warn('⚠️ [AUDIO] Длительная тишина - возможно микрофон не работает');
          }
        } else {
          silenceCounter = 0;
          if (logCount % 100 === 0) {
            debugRecorderLog('✅ [AUDIO] Звук обнаружен!');
          }
        }

        if (debug) {
          logAudioData(stream);
        }
      }
    }, 1000); // Проверяем каждую секунду
  };

  const stopVideoStatsMonitoring = useCallback(() => {
    if (videoStatsIntervalRef.current) {
      clearInterval(videoStatsIntervalRef.current);
      videoStatsIntervalRef.current = null;
    }
    lastVideoStatsRef.current.clear();
  }, []);

  const startVideoStatsMonitoring = useCallback(
    (senders: Array<{ sender: RTCRtpSender; key: string; label: string }>) => {
      stopVideoStatsMonitoring();

      if (senders.length === 0) return;

      videoSendersRef.current = senders;

      const logSelectedIcePair = async () => {
        const pc = peerConnectionRef.current;
        if (!pc) return;

        try {
          const stats = await pc.getStats();
          const reports = Array.from(stats.values()) as IceReport[];
          const { selectedPair, transport, byId } = selectPreferredIceCandidatePair(reports);

          if (!selectedPair) {
            debugRecorderLog('🧊 [ICE] selected candidate-pair: NOT FOUND (browser did not expose it)');
            return;
          }

          const local = selectedPair.localCandidateId ? byId.get(selectedPair.localCandidateId) : undefined;
          const remote = selectedPair.remoteCandidateId
            ? byId.get(selectedPair.remoteCandidateId)
            : undefined;
          const localRecord = local as Record<string, unknown> | undefined;
          const remoteRecord = remote as Record<string, unknown> | undefined;
          const selectedPairRecord = selectedPair as Record<string, unknown>;
          const transportRecord = transport as Record<string, unknown> | null;

          const localIp =
            typeof localRecord?.ip === 'string'
              ? localRecord.ip
              : typeof localRecord?.address === 'string'
                ? localRecord.address
                : undefined;
          const remoteIp =
            typeof remoteRecord?.ip === 'string'
              ? remoteRecord.ip
              : typeof remoteRecord?.address === 'string'
                ? remoteRecord.address
                : undefined;
          const localPort = typeof localRecord?.port === 'number' ? localRecord.port : undefined;
          const remotePort = typeof remoteRecord?.port === 'number' ? remoteRecord.port : undefined;
          const currentRoundTripTime =
            typeof selectedPairRecord.currentRoundTripTime === 'number'
              ? Number(selectedPairRecord.currentRoundTripTime.toFixed(3))
              : null;
          const availableOutgoingBitrateKbps =
            typeof selectedPairRecord.availableOutgoingBitrate === 'number'
              ? Math.round(selectedPairRecord.availableOutgoingBitrate / 1000)
              : null;

          debugRecorderLog('🧊 [ICE] Selected candidate-pair', {
            // типы кандидатов: host/srflx/relay
            localCandidateType: localRecord?.candidateType ?? null,
            remoteCandidateType: remoteRecord?.candidateType ?? null,

            // протокол: udp/tcp (если tcp — часто хуже для видео)
            localProtocol: localRecord?.protocol ?? null,
            remoteProtocol: remoteRecord?.protocol ?? null,

            // адреса
            localAddr: formatIceAddress(localIp, localPort),
            remoteAddr: formatIceAddress(remoteIp, remotePort),

            // RTT и пропускная способность (самые важные)
            currentRoundTripTime,
            availableOutgoingBitrateKbps,

            // джиттер/потери на отправке (если есть)
            packetsSent: selectedPairRecord.packetsSent ?? null,
            packetsReceived: selectedPairRecord.packetsReceived ?? null,
            packetsDiscardedOnSend: selectedPairRecord.packetsDiscardedOnSend ?? null,

            // полезно для понимания “путь через VPN/relay”
            networkType: localRecord?.networkType ?? null,
            vpn: localRecord?.vpn ?? null, // редко бывает
            relayProtocol: localRecord?.relayProtocol ?? null,
          });

          if (transportRecord) {
            debugRecorderLog('🔐 [DTLS/Transport]', {
              dtlsState: transportRecord.dtlsState ?? null,
              selectedCandidatePairId: transportRecord.selectedCandidatePairId ?? null,
              localCertificateId: transportRecord.localCertificateId ?? null,
              remoteCertificateId: transportRecord.remoteCertificateId ?? null,
            });
          }
        } catch (e) {
          console.warn('⚠️ [ICE] Failed to read pc.getStats()', e);
        }
      };

      videoStatsIntervalRef.current = setInterval(() => {
        // Лог ICE пары (один раз на тик, не на каждого sender)
        // чтобы не спамить лишним
        void logSelectedIcePair();

        for (const { sender, key, label } of videoSendersRef.current) {
          sender
            .getStats()
            .then((stats) => {
              let outboundVideo: any | null = null;
              let remoteInbound: any | null = null;

              stats.forEach((report: any) => {
                if (report.type === 'outbound-rtp' && report.kind === 'video') {
                  outboundVideo = report;
                }
                // Иногда remote-inbound-rtp доступен через sender.getStats()
                if (report.type === 'remote-inbound-rtp' && report.kind === 'video') {
                  remoteInbound = report;
                }
              });

              if (!outboundVideo) return;

              const outbound = outboundVideo as ExtendedOutboundVideoStats;

              const isRemote = (outbound as RTCOutboundRtpStreamStats & { isRemote?: boolean }).isRemote;
              if (isRemote) return;

              const framesEncoded = outbound.framesEncoded;
              const framesSent = outbound.framesSent;
              const bytesSent = outbound.bytesSent;
              const frameWidth = outbound.frameWidth;
              const frameHeight = outbound.frameHeight;
              const framesPerSecond = outbound.framesPerSecond;
              const qualityLimitationReason = outbound.qualityLimitationReason;
              const qualityLimitationDurations = outbound.qualityLimitationDurations;
              const encoderImplementation = outbound.encoderImplementation;

              const last = lastVideoStatsRef.current.get(key);
              const timestamp = outbound.timestamp;
              const { fpsCalculated, bitrateKbps, snapshot } = calculateVideoSenderRates(
                {
                  timestamp,
                  framesEncoded,
                  framesSent,
                  bytesSent,
                },
                last,
              );

              lastVideoStatsRef.current.set(key, snapshot);

              debugRecorderLog('🎥 [VIDEO STATS] Outbound', {
                key,
                label,
                fpsReported: typeof framesPerSecond === 'number' ? Number(framesPerSecond.toFixed(1)) : null,
                fpsCalculated: typeof fpsCalculated === 'number' ? Number(fpsCalculated.toFixed(1)) : null,
                bitrateKbps: typeof bitrateKbps === 'number' ? Math.round(bitrateKbps) : null,
                frameWidth,
                frameHeight,
                framesEncoded,
                framesSent,

                // Супер важно: причина деградации
                qualityLimitationReason: qualityLimitationReason ?? null,
                qualityLimitationDurations: qualityLimitationDurations ?? null,

                // feedback, если доступно
                nackCount: outbound.nackCount ?? null,
                pliCount: outbound.pliCount ?? null,
                firCount: outbound.firCount ?? null,

                encoderImplementation: encoderImplementation ?? null,
              });

              if (remoteInbound) {
                debugRecorderLog('📡 [VIDEO STATS] Remote inbound (feedback)', {
                  // Потери/джиттер на удалённой стороне (если браузер даёт)
                  packetsLost: remoteInbound.packetsLost ?? null,
                  jitter: remoteInbound.jitter ?? null,
                  roundTripTime:
                    typeof remoteInbound.roundTripTime === 'number'
                      ? Number(remoteInbound.roundTripTime.toFixed(3))
                      : null,
                  fractionLost: remoteInbound.fractionLost ?? null,
                  pliCount: remoteInbound.pliCount ?? null,
                  nackCount: remoteInbound.nackCount ?? null,
                });
              }
            })
            .catch((error) => {
              console.warn('⚠️ [VIDEO] Не удалось получить stats отправки', error);
            });
        }
      }, VIDEO_STATS_INTERVAL_MS);
    },
    [stopVideoStatsMonitoring],
  );

  const addMediaTracks = useCallback(async (peerConnection: RTCPeerConnection, stream: MediaStream) => {
    const audioTracks = stream.getAudioTracks();
    const videoTracks = stream.getVideoTracks();
    const videoSenders: Array<{ sender: RTCRtpSender; key: string; label: string }> = [];

    const logVideoTrackDiagnostics = (track: MediaStreamTrack, stage: 'before' | 'after') => {
      const settings = track.getSettings();
      const displaySurface = (settings as MediaTrackSettings & { displaySurface?: string }).displaySurface;
      const constraints = typeof track.getConstraints === 'function' ? track.getConstraints() : undefined;
      const capabilities = typeof track.getCapabilities === 'function' ? track.getCapabilities() : undefined;
      const frameRateCaps = capabilities?.frameRate;

      debugRecorderLog(`🎥 [VIDEO] ${stage} track diagnostics:`, {
        width: settings.width,
        height: settings.height,
        frameRate: settings.frameRate,
        displaySurface,
        constraints: constraints
          ? { frameRate: constraints.frameRate, width: constraints.width, height: constraints.height }
          : undefined,
        capabilities: capabilities
          ? { frameRate: frameRateCaps, width: capabilities.width, height: capabilities.height }
          : undefined,
      });

      if (frameRateCaps?.max !== undefined && frameRateCaps.max < 30) {
        console.warn('⚠️ [VIDEO] Ограничение capture FPS на устройстве', {
          maxFrameRate: frameRateCaps.max,
        });
      }
    };

    const applyVideoCodecPreferences = (sender: RTCRtpSender) => {
      const transceiver = peerConnection.getTransceivers().find((item) => item.sender === sender);
      if (!transceiver || typeof transceiver.setCodecPreferences !== 'function') return;

      const preferredCodecs = getPreferredVideoCodecs();
      if (!preferredCodecs) return;

      try {
        transceiver.setCodecPreferences(preferredCodecs);
        debugRecorderLog(
          '🎥 [VIDEO] Предпочтения кодеков обновлены:',
          preferredCodecs.map((codec) => codec.mimeType),
        );
      } catch (error) {
        console.warn('⚠️ [VIDEO] Не удалось применить codec preferences', error);
      }
    };

    const configureVideoSender = async (sender: RTCRtpSender, track: MediaStreamTrack) => {
      // 1) contentHint
      try {
        track.contentHint = 'detail';
        debugRecorderLog('🎥 [VIDEO] contentHint установлен:', track.contentHint);
      } catch (error) {
        console.warn('⚠️ [VIDEO] Не удалось выставить contentHint', error);
      }

      logVideoTrackDiagnostics(track, 'before');

      // 2) Resolution first (always try)
      try {
        await track.applyConstraints({
          width: { ideal: 1280, max: 1280 },
          height: { ideal: 720, max: 720 },
          frameRate: { ideal: TARGET_VIDEO_FPS, max: TARGET_VIDEO_FPS },
        });
      } catch (e) {
        console.warn('⚠️ [VIDEO] Не удалось применить 1280x720 constraints', e);
      }

      logVideoTrackDiagnostics(track, 'after');

      const settings = track.getSettings();
      const displaySurface = (settings as MediaTrackSettings & { displaySurface?: string }).displaySurface;

      // 4) bitrate: фиксированный потолок лучше, чем “estimate” для плохой сети/turn
      const targetMaxBitrate = 4_000_000;

      debugRecorderLog('🎥 [VIDEO] Параметры трека после applyConstraints:', {
        width: settings.width,
        height: settings.height,
        frameRate: settings.frameRate,
        displaySurface,
        targetMaxBitrate,
      });

      // 5) sender params
      try {
        const parameters = sender.getParameters();
        if (!parameters.encodings || parameters.encodings.length === 0) {
          parameters.encodings = [{}];
        }

        const [encoding] = parameters.encodings;
        encoding.maxBitrate = targetMaxBitrate;
        encoding.maxFramerate = TARGET_VIDEO_FPS;

        // страховка: если constraints не применились и остался 1920x1200
        // то downscale поможет не убить сеть
        encoding.scaleResolutionDownBy = 1; // поставь 2, если видишь что width/height не применились

        parameters.degradationPreference = 'balanced';

        await sender.setParameters(parameters);

        debugRecorderLog('🎥 [VIDEO] Параметры отправки обновлены:', {
          encodings: parameters.encodings,
          degradationPreference: parameters.degradationPreference,
        });
      } catch (error) {
        console.warn('⚠️ [VIDEO] Не удалось обновить параметры отправки', error);
      }
    };

    debugRecorderLog(`🔊 [AUDIO] Добавляем ${audioTracks.length} аудио треков`);
    audioTracks.forEach((track, index) => {
      if (!track.enabled || track.muted || track.readyState !== 'live') {
        console.warn(`⚠️ [AUDIO] Трек ${index + 1} может не отправляться`, {
          enabled: track.enabled,
          muted: track.muted,
          readyState: track.readyState,
        });
      }
      const sender = peerConnection.addTrack(track, stream);
      debugRecorderLog(`  ✅ Трек ${index + 1} добавлен:`, {
        id: track.id,
        label: track.label,
        hasTrack: sender.track !== null,
      });

      const settings = track.getSettings();
      debugRecorderLog(`  ⚙️  Параметры отправки трека ${index + 1}:`, {
        sampleRate: settings.sampleRate,
        sampleSize: settings.sampleSize,
        channelCount: settings.channelCount,
      });
    });

    debugRecorderLog(`🎥 [VIDEO] Добавляем ${videoTracks.length} видео треков:`);
    for (const [index, track] of videoTracks.entries()) {
      if (!track.enabled || track.muted || track.readyState !== 'live') {
        console.warn(`⚠️ [VIDEO] Трек ${index + 1} может не отправляться`, {
          enabled: track.enabled,
          muted: track.muted,
          readyState: track.readyState,
        });
      }

      const sender = peerConnection.addTrack(track, stream);
      applyVideoCodecPreferences(sender);
      await configureVideoSender(sender, track);

      debugRecorderLog(`  ✅ Видео трек ${index + 1} добавлен:`, {
        id: track.id,
        label: track.label,
        hasTrack: sender.track !== null,
      });

      videoSenders.push({
        sender,
        key: track.id || `video-${index + 1}`,
        label: track.label || `Video ${index + 1}`,
      });
    }

    videoSendersRef.current = videoSenders;
    return videoSenders;
  }, []);

  const startAudioStreaming = useCallback(
    async (audioStream?: MediaStream, options?: { meetingId?: string; connId?: string }) => {
      try {
        debugRecorderLog('🚀 [AUDIO] Начало аудио стриминга...');

        let stream = audioStream;
        if (!stream) {
          stream = await getAudioStream();
        }

        debugRecorderLog('🎯 [AUDIO] Используемый поток:', {
          id: stream.id,
          active: stream.active,
          tracks: stream.getTracks().map((t) => ({
            kind: t.kind,
            label: t.label,
            enabled: t.enabled,
            muted: t.muted,
          })),
        });

        const audioTracksForSend = stream.getAudioTracks();
        const videoTracksForSend = stream.getVideoTracks();

        if (audioTracksForSend.length === 0) {
          const message = 'Нет аудио треков в переданном потоке';
          console.error(`❌ [AUDIO] ${message}`);
          onError?.(i18n.t('meetings:recording.errors.webrtc_failed'));
          throw new Error(message);
        }
        if (videoTracksForSend.length === 0) {
          const message = 'Нет видео треков в переданном потоке';
          console.error(`❌ [VIDEO] ${message}`);
          onError?.(i18n.t('meetings:recording.errors.webrtc_failed'));
          throw new Error(message);
        }

        const targetMeetingId = options?.meetingId ?? meetingId;
        if (!targetMeetingId) {
          throw new Error(i18n.t('meetings:recording.errors.meeting_id_missing'));
        }

        const recordId = crypto.randomUUID();
        debugRecorderLog('🆔 [AUDIO] Record ID:', recordId);

        const configuration = buildIceConfiguration(iceServers, iceTransportPolicy);
        debugRecorderLog('🔧 [AUDIO] ICE Configuration:', configuration.iceServers);

        const existingPeer = peerConnectionRef.current;
        const canReuse = options?.connId && isPeerActive(existingPeer);
        const peerConnection = canReuse ? existingPeer! : new RTCPeerConnection(configuration);
        peerConnectionRef.current = peerConnection;

        debugRecorderLog(canReuse ? '♻️ [AUDIO] Переиспользуем соединение' : '✅ [AUDIO] Новое соединение');

        const videoSenders = await addMediaTracks(peerConnection, stream);
        videoSendersRef.current = videoSenders;

        let pendingCandidates: RTCIceCandidate[] = [];
        let currentConnId: string | null = options?.connId || null;

        peerConnection.onicecandidate = async (event) => {
          if (!event.candidate) return;

          if (!currentConnId) {
            pendingCandidates.push(event.candidate);
            return;
          }

          try {
            await candidateMutation.mutateAsync({
              connId: currentConnId,
              body: {
                candidate: event.candidate.candidate,
                sdpMid: event.candidate.sdpMid || '',
                sdpMLineIndex: event.candidate.sdpMLineIndex ?? 0,
              },
            });
            debugRecorderLog('✅ [AUDIO] ICE candidate отправлен');
          } catch (error) {
            console.error('❌ [AUDIO] Ошибка отправки ICE candidate:', error);
          }
        };

        debugRecorderLog('📝 [AUDIO] Создаем offer...');
        const offer = await peerConnection.createOffer();

        debugRecorderLog('📄 [AUDIO] Offer SDP (первые 500 символов):', offer.sdp?.substring(0, 500) + '...');

        await peerConnection.setLocalDescription(offer);
        debugRecorderLog('✅ [AUDIO] setLocalDescription выполнен');

        const queryParams: Record<string, string> = {
          meeting_id: targetMeetingId,
          record_id: recordId,
          x_user_id: 'test-user-id', // Замените на реальный ID пользователя
        };

        if (options?.connId) {
          queryParams.conn_id = options.connId;
        }

        debugRecorderLog('📤 [AUDIO] Отправляем offer на сервер...');
        const response = await offerMutation.mutateAsync({
          query: queryParams,
          body: {
            type: 'offer',
            sdp: offer.sdp || '',
          },
        });

        debugRecorderLog('📥 [AUDIO] Ответ сервера:', response);

        const { conn_id, answer } = response;

        setConnectionId(conn_id);
        currentConnId = conn_id;
        debugRecorderLog('✅ [AUDIO] Получен conn_id:', conn_id);

        if (pendingCandidates.length > 0) {
          debugRecorderLog(`📤 [AUDIO] Отправляем ${pendingCandidates.length} накопленных кандидатов`);
          for (const candidate of pendingCandidates) {
            try {
              await candidateMutation.mutateAsync({
                connId: conn_id,
                body: {
                  candidate: candidate.candidate,
                  sdpMid: candidate.sdpMid || '',
                  sdpMLineIndex: candidate.sdpMLineIndex ?? 0,
                },
              });
            } catch (error) {
              console.error('❌ [AUDIO] Ошибка отправки накопленного кандидата:', error);
            }
          }
        }

        if (answer?.sdp) {
          debugRecorderLog('📥 [AUDIO] Устанавливаем remote description...');

          debugRecorderLog('📄 [AUDIO] Answer SDP (первые 500 символов):', answer.sdp.substring(0, 500) + '...');

          const remoteDescription = new RTCSessionDescription({
            type: 'answer',
            sdp: answer.sdp,
          });

          await peerConnection.setRemoteDescription(remoteDescription);
          debugRecorderLog('✅ [AUDIO] Remote description установлен');
        }

        peerConnection.onconnectionstatechange = () => {
          debugRecorderLog('🔗 [AUDIO] Connection state:', peerConnection.connectionState);
          const connected = peerConnection.connectionState === 'connected';
          setIsConnected(connected);

          if (connected) {
            startVideoStatsMonitoring(videoSendersRef.current);
          } else if (
            peerConnection.connectionState === 'failed' ||
            peerConnection.connectionState === 'disconnected' ||
            peerConnection.connectionState === 'closed'
          ) {
            stopVideoStatsMonitoring();
          }
        };

        peerConnection.oniceconnectionstatechange = () => {
          debugRecorderLog('🧊 [AUDIO] ICE connection state:', peerConnection.iceConnectionState);
        };

        return conn_id;
      } catch (error) {
        console.error('❌ [AUDIO] Ошибка стриминга:', error);
        onError?.(i18n.t('meetings:recording.errors.webrtc_failed'));
        throw error;
      }
    },
    [
      addMediaTracks,
      candidateMutation,
      getAudioStream,
      iceServers,
      iceTransportPolicy,
      meetingId,
      offerMutation,
      onError,
      startVideoStatsMonitoring,
      stopVideoStatsMonitoring,
    ],
  );

  // Очистка при размонтировании
  useEffect(() => {
    return () => {
      if (audioTestIntervalRef.current) {
        clearInterval(audioTestIntervalRef.current);
      }
      if (audioLevelMeterRef.current) {
        audioLevelMeterRef.current.disconnect();
      }
      stopVideoStatsMonitoring();
    };
  }, [stopVideoStatsMonitoring]);

  // Функция остановки
  const stopStreaming = useCallback(async () => {
    debugRecorderLog('🛑 [AUDIO] Останавливаем стриминг...');

    if (audioTestIntervalRef.current) {
      clearInterval(audioTestIntervalRef.current);
      audioTestIntervalRef.current = null;
    }

    if (audioLevelMeterRef.current) {
      audioLevelMeterRef.current.disconnect();
      audioLevelMeterRef.current = null;
    }

    if (peerConnectionRef.current) {
      peerConnectionRef.current.close();
      peerConnectionRef.current = null;
    }

    stopVideoStatsMonitoring();
    videoSendersRef.current = [];

    if (connectionId) {
      try {
        await deleteMutation.mutateAsync({
          connId: connectionId,
        });
        debugRecorderLog('✅ [AUDIO] Соединение закрыто на сервере');
      } catch (error) {
        console.error('❌ [AUDIO] Ошибка закрытия соединения:', error);
      }
    }

    setIsConnected(false);
    setConnectionId(null);
  }, [connectionId, deleteMutation, stopVideoStatsMonitoring]);

  return {
    startStreaming: startAudioStreaming,
    stopStreaming,
    isConnected,
    connectionId,
  };
};
