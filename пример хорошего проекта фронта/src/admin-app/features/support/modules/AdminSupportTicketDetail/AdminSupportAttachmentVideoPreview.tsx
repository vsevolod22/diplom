import { useState } from 'react';
import { useIsMobile } from '@/shared/hooks';
import {
  MediaPlayer,
  MediaPlayerControls,
  MediaPlayerControlsOverlay,
  MediaPlayerError,
  MediaPlayerFullscreen,
  MediaPlayerLoading,
  MediaPlayerPlay,
  MediaPlayerSeek,
  MediaPlayerSeekBackward,
  MediaPlayerSeekForward,
  MediaPlayerSettings,
  MediaPlayerVideo,
  MediaPlayerVolume,
} from '@/shared/ui/MediaPlayer/MediaPlayer';

interface AdminSupportAttachmentVideoPreviewProps {
  fileName: string;
  previewUrl: string;
  sourceType?: string;
}

export const AdminSupportAttachmentVideoPreview = ({
  fileName,
  previewUrl,
  sourceType,
}: AdminSupportAttachmentVideoPreviewProps) => {
  const isMobile = useIsMobile();
  const [isFullscreen, setIsFullscreen] = useState(false);

  return (
    <MediaPlayer
      autoHide
      label={fileName}
      description="Предпросмотр видео из обращения"
      onFullscreenChange={setIsFullscreen}
      className="group size-full rounded-none bg-black text-white [&_video]:size-full"
    >
      <MediaPlayerVideo className="size-full" preload="metadata" playsInline crossOrigin="anonymous">
        <source src={previewUrl} type={sourceType ?? 'video/mp4'} />
      </MediaPlayerVideo>
      <MediaPlayerLoading />
      <MediaPlayerError />
      <MediaPlayerControlsOverlay />
      <MediaPlayerControls className="flex flex-col items-stretch gap-3 to-transparent px-4 pt-12 pb-4 sm:px-6">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-1.5">
            {(!isMobile || isFullscreen) && (
              <MediaPlayerSeekBackward className="light:hover:bg-black/40" seconds={10} />
            )}
            <MediaPlayerPlay className="fill-foreground light:hover:bg-black/40" />
            {(!isMobile || isFullscreen) && (
              <MediaPlayerSeekForward className="light:hover:bg-black/40" seconds={10} />
            )}
          </div>
          <MediaPlayerSeek withTime className="max-w-full fill-foreground" colorScheme="light" />
          <div className="flex items-center gap-1.5">
            {(!isMobile || isFullscreen) && (
              <MediaPlayerVolume expandable className="fill-foreground text-danger" />
            )}
            {(!isMobile || isFullscreen) && <MediaPlayerSettings />}
            <MediaPlayerFullscreen />
          </div>
        </div>
      </MediaPlayerControls>
    </MediaPlayer>
  );
};
