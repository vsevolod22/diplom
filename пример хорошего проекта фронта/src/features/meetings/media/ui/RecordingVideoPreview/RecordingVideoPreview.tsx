import { useTranslation } from 'react-i18next';
import { cn } from '@/shared/utils';
import { Loader2, Pause, Play, Square } from 'lucide-react';
import { useEffect, useState, type RefObject } from 'react';

export interface RecordingVideoPreviewProps {
  videoRef: RefObject<HTMLVideoElement>;
  onStop: () => void;
  className?: string;
  isSharing?: boolean;
}

/**
 * Показывает preview текущей записи экрана и кнопку её остановки.
 * @returns JSX видео-превью записи с управляющей кнопкой.
 */
export const RecordingVideoPreview = ({
  videoRef,
  onStop,
  className,
  isSharing = false,
}: RecordingVideoPreviewProps) => {
  const { t } = useTranslation('meetings');
  // Хранит длительность текущей записи в секундах.
  const [recordingTime, setRecordingTime] = useState(0);
  // Хранит состояние паузы локального таймера preview.
  const [isPaused, setIsPaused] = useState(false);
  const [isHovered, setIsHovered] = useState(false);

  // Увеличивает локальный таймер только пока запись действительно идёт.
  useEffect(() => {
    if (!isSharing || isPaused) {
      return;
    }

    const interval = setInterval(() => {
      setRecordingTime((prev) => prev + 1);
    }, 1000);

    return () => clearInterval(interval);
  }, [isSharing, isPaused]);

  // Форматирует длительность записи в `mm:ss`.
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins.toString().padStart(2, '0')}:${secs.toString().padStart(2, '0')}`;
  };

  // Переключает локальный режим паузы отображаемого таймера.
  const handlePauseToggle = () => {
    setIsPaused((prev) => !prev);
  };

  return (
    <div
      className={cn(
        'fixed top-6 right-6 z-50 h-[480px] w-[640px] overflow-hidden rounded-xl border border-border bg-fill-primary shadow-lg',
        className,
      )}
      onMouseEnter={() => setIsHovered(true)}
      onMouseLeave={() => setIsHovered(false)}
    >
      <video
        ref={videoRef}
        autoPlay
        muted
        playsInline
        className={cn('h-full w-full object-cover', !isSharing && 'opacity-0')}
      />

      {!isSharing && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-fill-secondary">
          <Loader2 className="size-8 animate-spin text-primary" />
          <p className="font-medium text-sm text-text-tertiary">{t('recording.preview.loading')}</p>
        </div>
      )}

      {isSharing && (
        <div className="absolute top-3 left-3 flex items-center gap-1.5 rounded-lg bg-black/50 px-2.5 py-1.5">
          <div className={cn('size-1.5 rounded-full bg-red-400', !isPaused && 'animate-pulse')} />
          <span className="font-semibold text-white text-xs leading-4">
            {isPaused ? t('recording.preview.paused') : t('recording.preview.recording')}
          </span>
        </div>
      )}

      {isSharing && (
        <div className="absolute top-3 right-3 rounded-lg bg-black/50 px-2.5 py-1.5">
          <span className="font-semibold text-lg text-white uppercase leading-6">
            {formatTime(recordingTime)}
          </span>
        </div>
      )}

      {isSharing && (
        <div
          className={cn(
            'absolute right-3 bottom-3 flex items-center gap-2 rounded-xl bg-black/0 transition-all duration-200 ease-out',
            isHovered ? 'translate-y-0 opacity-100' : 'pointer-events-none translate-y-2 opacity-0',
          )}
        >
          <button
            type="button"
            onClick={handlePauseToggle}
            className="flex size-9 items-center justify-center rounded-lg bg-black/50 transition-colors duration-200 hover:bg-black/70"
          >
            {isPaused ? <Play className="size-4 text-white" /> : <Pause className="size-4 text-white" />}
          </button>
          <button
            type="button"
            onClick={onStop}
            className="flex size-9 items-center justify-center rounded-lg bg-black/50 transition-colors duration-200 hover:bg-black/70"
          >
            <Square className="size-3.5 fill-red-400 text-red-400" />
          </button>
        </div>
      )}
    </div>
  );
};
