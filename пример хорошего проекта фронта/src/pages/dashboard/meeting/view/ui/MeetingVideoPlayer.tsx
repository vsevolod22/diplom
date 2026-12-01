import { useIsMobile } from '@/shared/hooks';
import { useMemo, useState } from 'react';
import { MediaPlayer, MediaPlayerAudio, MediaPlayerControls, MediaPlayerControlsOverlay, MediaPlayerError, MediaPlayerFullscreen, MediaPlayerLoading, MediaPlayerPlay, MediaPlayerSeek, MediaPlayerSeekBackward, MediaPlayerSeekForward, MediaPlayerSettings, MediaPlayerVideo, MediaPlayerVolume } from '@/shared/ui/MediaPlayer/MediaPlayer';
import { cn } from '@/shared/utils';
import { buildChaptersTrack } from '../model/buildChaptersTrack';
import type { MeetingRecordingAsset } from '../model/types';
import { useTranslation } from 'react-i18next';

interface MeetingVideoPlayerProps {
  recording: MeetingRecordingAsset;
  className?: string;
  autoHideControls?: boolean;
  onRetry?: () => void;
  onReload?: () => void;
}

const AUDIO_PLAYER_CLASSES = [
  'border border-fill-quaternary bg-fill-secondary text-text-tertiary',
  '![&_[data-slot=button]]:bg-transparent ![&_[data-slot=button]]:text-text-quaternary ![&_[data-slot=button]]:fill-text-quaternary',
  '![&_[data-slot=button]:hover]:bg-black/5 ![&_[data-slot=button]:active]:bg-black/10',
  '![&_[data-slot=media-player-seek]]:fill-text-quaternary',
];

const AUDIO_CONTROLS_CLASSES = [
  'relative inset-auto flex-row items-center gap-3 rounded-2xl border border-fill-tertiary bg-fill-secondary px-4 py-3 text-text-quaternary sm:px-5 sm:py-3',
  '[&_[data-slot=button]]:bg-transparent [&_[data-slot=button]]:text-text-quaternary [&_[data-slot=button]_svg]:text-text-quaternary',
  '[&_[data-slot=button]_svg]:fill-text-quaternary [&_[data-slot=button]_svg]:stroke-text-quaternary',
  '[&_[data-slot=button]_path]:fill-current [&_[data-slot=button]_path]:stroke-current',
  '[&_[data-slot=button]:hover]:bg-black/5 [&_[data-slot=button]:active]:bg-black/10',
];

/**
 * Отрисовывает плеер записи встречи с обработкой ошибок и повторной загрузки.
 * Принимает запись, настройки отображения и callbacks, возвращает JSX видеоплеера.
 */
export const MeetingVideoPlayer = ({ recording, className, autoHideControls = true, onRetry, onReload }: MeetingVideoPlayerProps) => {
  const { t } = useTranslation('meetings');
  const isMobile = useIsMobile();
  const [isFullscreen, setIsFullscreen] = useState(false);
  const { title, description, poster, source, chapters, captions } = recording;

  const isAudio = useMemo(() => {
    try {
      const srcUrl = new URL(source.src, globalThis.location?.href ?? 'http://localhost');
      const pathname = srcUrl.pathname.toLowerCase();
      if (/\.(mp4|m4v|webm|mov)$/i.test(pathname)) return false;
      if (/\.(mp3|m4a|aac|wav|ogg|flac)$/i.test(pathname)) return true;
    } catch {
      // ignore URL parsing errors
    }
    if (source.type?.startsWith('audio')) return true;
    if (source.type && !source.type.startsWith('audio')) return false;
    return false;
  }, [source.src, source.type]);

  const chaptersTrackSrc = useMemo(() => {
    if (!chapters?.length) return null;
    const vtt = buildChaptersTrack(chapters);
    return `data:text/vtt;charset=utf-8,${encodeURIComponent(vtt)}`;
  }, [chapters]);

  return (
    <section className={cn('flex flex-col items-center gap-3', className)}>
      <div className="w-full">
        <MediaPlayer
          autoHide={isAudio ? false : autoHideControls}
          label={title}
          description={description ?? (isAudio ? t('view.player.audio_description') : t('view.player.video_description'))}
          onFullscreenChange={setIsFullscreen}
          className={cn('group relative w-full overflow-hidden rounded-2xl', isAudio ? AUDIO_PLAYER_CLASSES : 'aspect-video bg-black/70 text-white')}
        >
          {isAudio ? (
            <MediaPlayerAudio className="sr-only" preload="metadata" crossOrigin="anonymous">
              <source src={source.src} type={source.type ?? 'audio/mpeg'} />
              {chaptersTrackSrc && <track kind="chapters" src={chaptersTrackSrc} label="Chapters" default />}
              {captions?.map((track) => (
                <track key={`${track.srclang}-${track.label}`} kind={track.kind ?? 'subtitles'} srcLang={track.srclang} src={track.src} label={track.label} default={track.default} />
              ))}
            </MediaPlayerAudio>
          ) : (
            <MediaPlayerVideo preload="metadata" playsInline crossOrigin="anonymous" poster={poster}>
              <source src={source.src} type={source.type ?? 'video/mp4'} />
              {chaptersTrackSrc && <track kind="chapters" src={chaptersTrackSrc} label="Chapters" default />}
              {captions?.map((track) => (
                <track key={`${track.srclang}-${track.label}`} kind={track.kind ?? 'subtitles'} srcLang={track.srclang} src={track.src} label={track.label} default={track.default} />
              ))}
            </MediaPlayerVideo>
          )}
          <MediaPlayerLoading className={isAudio ? 'text-slate-400 dark:text-primary' : undefined} />
          <MediaPlayerError onRetry={onRetry} onReload={onReload} />
          {!isAudio && <MediaPlayerControlsOverlay />}
          {isAudio ? null : (
            <div className="flex flex-col gap-2 px-4 pt-6 sm:px-6">
              <p className="font-semibold text-base sm:text-lg text-white">{title}</p>
              {description && <p className="text-white/80 text-xs sm:text-sm leading-relaxed line-clamp-2">{description}</p>}
            </div>
          )}
          <MediaPlayerControls className={cn('flex flex-col items-stretch gap-3 to-transparent px-4 pt-12 pb-4 sm:px-6', isAudio && AUDIO_CONTROLS_CLASSES)}>
            <div className={`flex items-center gap-2 ${isAudio ? 'w-full' : ''}`}>
              <div className="flex items-center gap-1.5">
                {(!isMobile || isFullscreen || (isAudio && !isMobile)) && (
                  <MediaPlayerSeekBackward className={cn(isAudio && ['[&_[data-slot=button]]:text-text-quaternary', '[&_svg]:stroke-text-quaternary', '[&_svg_path]:stroke-current', 'light:!text-black', 'light:[&_svg]:!stroke-black', 'light:[&_svg_path]:!stroke-black'], 'light:hover:bg-black/40')} seconds={10} />
                )}
                <MediaPlayerPlay className={cn('fill-foreground', isAudio && ['[&_[data-slot=button]]:text-text-quaternary', '[&_svg]:fill-text-quaternary', '[&_svg]:stroke-text-quaternary', '[&_svg_path]:fill-current', '[&_svg_path]:stroke-current', 'light:!text-black', 'light:[&_svg]:!fill-black', 'light:[&_svg]:!stroke-black', 'light:[&_svg_path]:!fill-black', 'light:[&_svg_path]:!stroke-black'], 'light:hover:bg-black/40')} />
                {(!isMobile || isFullscreen || (isAudio && !isMobile)) && (
                  <MediaPlayerSeekForward className={cn(isAudio && ['[&_[data-slot=button]]:text-text-quaternary', '[&_svg]:stroke-text-quaternary', '[&_svg_path]:stroke-current', 'light:!text-black', 'light:[&_svg]:!stroke-black', 'light:[&_svg_path]:!stroke-black'], 'light:hover:bg-black/40')} seconds={10} />
                )}
              </div>
              <MediaPlayerSeek
                withTime
                className={cn('max-w-full fill-foreground', isAudio && ['text-text-quaternary fill-text-quaternary', '[&_[data-slot=media-player-seek-track]]:bg-white', '[&_[data-slot=media-player-seek-range]]:bg-slate-300', '[&_[data-slot=media-player-seek-hover-range]]:bg-slate-300/70', '[&_[data-slot=media-player-seek-thumb]]:bg-primary', '[&_[data-slot=media-player-seek-buffered]]:bg-white/60'])}
                colorScheme="light"
              />
              <div className="flex items-center gap-1.5">
                {(!isMobile || isFullscreen || isAudio) && (
                  <MediaPlayerVolume
                    expandable
                    className={cn(!isAudio && 'fill-foreground', isAudio && ['text-text-quaternary fill-text-quaternary', '[&_[data-slot=media-player-volume-trigger]]:bg-transparent', '[&_[data-slot=media-player-volume-trigger]:hover]:bg-black/5', '[&_[data-slot=media-player-volume-trigger]:active]:bg-black/10', '[&_[data-slot=media-player-volume-trigger]_svg]:text-text-quaternary', '[&_[data-slot=media-player-volume-trigger]_svg]:fill-text-quaternary', '[&_[data-slot=media-player-volume-trigger]_svg]:stroke-text-quaternary', '[&_[data-slot=media-player-volume-track]]:bg-white', '[&_[data-slot=media-player-volume-range]]:bg-slate-200', '[&_[data-slot=media-player-volume-thumb]]:bg-primary'], 'text-danger')}
                  />
                )}
                {(!isMobile || isFullscreen) && !isAudio && <MediaPlayerSettings timings={chapters} />}
                {!isAudio && <MediaPlayerFullscreen />}
              </div>
            </div>
          </MediaPlayerControls>
        </MediaPlayer>
      </div>
    </section>
  );
};

export type { MeetingVideoPlayerProps };
