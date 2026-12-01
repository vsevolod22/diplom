import SettingsIcon from '@/assets/icons/MediaPlayerSettings.svg?react';
import { CheckIcon } from 'lucide-react';
import {
  MediaActionTypes,
  timeUtils,
  useMediaDispatch,
  useMediaSelector,
} from 'media-chrome/react/media-store';
import * as React from 'react';
import { useTranslation } from 'react-i18next';

import {
  FLOATING_MENU_SIDE_OFFSET,
  MediaPlayerTiming,
  SETTINGS_NAME,
  SPEEDS,
  useMediaPlayerContext,
  useStoreContext,
} from '../model';
import {
  MediaPlayerBadge as Badge,
  MediaPlayerButton as Button,
  MediaPlayerDropdownMenu as DropdownMenu,
  MediaPlayerDropdownMenuContent as DropdownMenuContent,
  MediaPlayerDropdownMenuItem as DropdownMenuItem,
  MediaPlayerDropdownMenuLabel as DropdownMenuLabel,
  MediaPlayerDropdownMenuSub as DropdownMenuSub,
  MediaPlayerDropdownMenuSubContent as DropdownMenuSubContent,
  MediaPlayerDropdownMenuSubTrigger as DropdownMenuSubTrigger,
  MediaPlayerDropdownMenuTrigger as DropdownMenuTrigger,
  resolveMediaPlayerClassName as cn,
} from '../model/media-player-shared-boundary';
import { MediaPlayerTooltip } from './portal-tooltip';

interface MediaPlayerSettingsProps
  extends
    React.ComponentProps<typeof DropdownMenuTrigger>,
    React.ComponentProps<typeof Button>,
    Omit<React.ComponentProps<typeof DropdownMenu>, 'dir'>,
    Pick<React.ComponentProps<typeof DropdownMenuContent>, 'sideOffset'> {
  speeds?: number[];
  timings?: MediaPlayerTiming[];
}

function MediaPlayerSettings(props: MediaPlayerSettingsProps) {
  const {
    open,
    defaultOpen,
    onOpenChange: onOpenChangeProp,
    sideOffset = FLOATING_MENU_SIDE_OFFSET,
    speeds = SPEEDS,
    modal = false,
    className,
    disabled,
    timings = [],
    ...settingsProps
  } = props;

  const context = useMediaPlayerContext(SETTINGS_NAME);
  const store = useStoreContext(SETTINGS_NAME);
  const dispatch = useMediaDispatch();
  const { t } = useTranslation('global');

  const mediaPlaybackRate = useMediaSelector((state) => state.mediaPlaybackRate ?? 1);
  const mediaSubtitlesList = useMediaSelector((state) => state.mediaSubtitlesList ?? []);
  const mediaSubtitlesShowing = useMediaSelector((state) => state.mediaSubtitlesShowing ?? []);
  const mediaRenditionList = useMediaSelector((state) => state.mediaRenditionList ?? []);
  const selectedRenditionId = useMediaSelector((state) => state.mediaRenditionSelected);
  const mediaCurrentTime = useMediaSelector((state) => state.mediaCurrentTime ?? 0);
  const [, seekableEnd = 0] = useMediaSelector((state) => state.mediaSeekable ?? [0, 0]);

  const isDisabled = disabled || context.disabled;
  const isSubtitlesActive = mediaSubtitlesShowing.length > 0;

  const onPlaybackRateChange = React.useCallback(
    (rate: number) => {
      dispatch({
        type: MediaActionTypes.MEDIA_PLAYBACK_RATE_REQUEST,
        detail: rate,
      });
    },
    [dispatch],
  );

  const onRenditionChange = React.useCallback(
    (renditionId: string) => {
      dispatch({
        type: MediaActionTypes.MEDIA_RENDITION_REQUEST,
        detail: renditionId === 'auto' ? undefined : renditionId,
      });
    },
    [dispatch],
  );

  const onSubtitlesToggle = React.useCallback(() => {
    dispatch({
      type: MediaActionTypes.MEDIA_TOGGLE_SUBTITLES_REQUEST,
      detail: false,
    });
  }, [dispatch]);

  const onShowSubtitleTrack = React.useCallback(
    (subtitleTrack: (typeof mediaSubtitlesList)[number]) => {
      dispatch({
        type: MediaActionTypes.MEDIA_TOGGLE_SUBTITLES_REQUEST,
        detail: false,
      });
      dispatch({
        type: MediaActionTypes.MEDIA_SHOW_SUBTITLES_REQUEST,
        detail: subtitleTrack,
      });
    },
    [dispatch],
  );

  const selectedSubtitleLabel = React.useMemo(() => {
    if (!isSubtitlesActive) return 'Off';
    if (mediaSubtitlesShowing.length > 0) {
      return mediaSubtitlesShowing[0]?.label ?? 'On';
    }
    return 'Off';
  }, [isSubtitlesActive, mediaSubtitlesShowing]);

  const normalizedTimings = React.useMemo(
    () =>
      timings
        .filter((timing): timing is MediaPlayerTiming => Number.isFinite(timing.timeInSeconds))
        .slice()
        .sort((a, b) => a.timeInSeconds - b.timeInSeconds),
    [timings],
  );

  const hasTimings = normalizedTimings.length > 0;

  const activeTiming = React.useMemo(() => {
    if (!normalizedTimings.length) {
      return null;
    }

    let current = normalizedTimings[0];

    for (const timing of normalizedTimings) {
      if (timing.timeInSeconds <= mediaCurrentTime) {
        current = timing;
      } else {
        break;
      }
    }

    return current ?? null;
  }, [normalizedTimings, mediaCurrentTime]);

  const onTimingSelect = React.useCallback(
    (timeInSeconds: number) => {
      dispatch({
        type: MediaActionTypes.MEDIA_SEEK_REQUEST,
        detail: timeInSeconds,
      });
    },
    [dispatch],
  );

  const formatTimingLabel = React.useCallback(
    (timeInSeconds: number) => timeUtils.formatTime(timeInSeconds, seekableEnd || timeInSeconds),
    [seekableEnd],
  );

  const selectedRenditionLabel = React.useMemo(() => {
    if (!selectedRenditionId) {
      return 'Auto';
    }

    const currentRendition = mediaRenditionList?.find((rendition) => rendition.id === selectedRenditionId);
    if (!currentRendition) {
      return 'Auto';
    }

    if (currentRendition.height) {
      return `${currentRendition.height}p`;
    }
    if (currentRendition.width) {
      return `${currentRendition.width}p`;
    }
    return currentRendition.id ?? 'Auto';
  }, [selectedRenditionId, mediaRenditionList]);

  const onOpenChange = React.useCallback(
    (open: boolean) => {
      store.setState('menuOpen', open);
      onOpenChangeProp?.(open);
    },
    [store.setState, onOpenChangeProp],
  );

  return (
    <DropdownMenu modal={modal} open={open} defaultOpen={defaultOpen} onOpenChange={onOpenChange}>
      <MediaPlayerTooltip tooltip={t('media_player.settings')}>
        <DropdownMenuTrigger asChild>
          <Button
            type="button"
            aria-controls={context.mediaId}
            aria-label="Settings"
            data-disabled={isDisabled ? '' : undefined}
            data-slot="media-player-settings"
            disabled={isDisabled}
            {...settingsProps}
            variant="ghost"
            size="icon"
            className={cn(
              'size-8 light:text-white light:hover:bg-black/40 aria-expanded:bg-accent/50',
              className,
            )}
          >
            <SettingsIcon className="size-5.5" />
          </Button>
        </DropdownMenuTrigger>
      </MediaPlayerTooltip>
      <DropdownMenuContent
        align="end"
        side="top"
        sideOffset={sideOffset}
        container={context.portalContainer}
        className="w-56 data-[side=top]:mb-0"
      >
        <DropdownMenuLabel className="sr-only">Settings</DropdownMenuLabel>
        <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <span className="flex-1">{t('media_player.speed')}</span>
            <Badge variant="secondary" className="rounded-sm">
              {mediaPlaybackRate}x
            </Badge>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            {speeds.map((speed) => (
              <DropdownMenuItem
                variant="default"
                key={speed}
                className="justify-between hover:bg-background-secondary"
                onSelect={() => onPlaybackRateChange(speed)}
              >
                {speed}x{mediaPlaybackRate === speed && <CheckIcon />}
              </DropdownMenuItem>
            ))}
          </DropdownMenuSubContent>
        </DropdownMenuSub>
        {context.isVideo && mediaRenditionList.length > 0 && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <span className="flex-1">Quality</span>
              <Badge variant="outline" className="rounded-sm">
                {selectedRenditionLabel}
              </Badge>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              <DropdownMenuItem className="justify-between" onSelect={() => onRenditionChange('auto')}>
                Auto
                {!selectedRenditionId && <CheckIcon />}
              </DropdownMenuItem>
              {mediaRenditionList
                .slice()
                .sort((a, b) => {
                  const aHeight = a.height ?? 0;
                  const bHeight = b.height ?? 0;
                  return bHeight - aHeight;
                })
                .map((rendition) => {
                  const label = rendition.height
                    ? `${rendition.height}p`
                    : rendition.width
                      ? `${rendition.width}p`
                      : (rendition.id ?? 'Unknown');

                  const selected = rendition.id === selectedRenditionId;

                  return (
                    <DropdownMenuItem
                      key={rendition.id}
                      className="justify-between"
                      onSelect={() => onRenditionChange(rendition.id ?? '')}
                    >
                      {label}
                      {selected && <CheckIcon />}
                    </DropdownMenuItem>
                  );
                })}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )}
        {/* Тайминг */}
        {/* {hasTimings && (
          <DropdownMenuSub>
            <DropdownMenuSubTrigger>
              <span className="flex-1">Timings</span>
              <Badge variant="outline" className="rounded-sm">
                {activeTiming?.label ?? '—'}
              </Badge>
            </DropdownMenuSubTrigger>
            <DropdownMenuSubContent>
              {normalizedTimings.map((timing) => (
                <DropdownMenuItem
                  key={timing.id}
                  className="items-start gap-2"
                  onSelect={() => onTimingSelect(timing.timeInSeconds)}
                >
                  <div className="flex flex-1 flex-col text-left">
                    <span className="font-medium text-sm leading-tight">{timing.label}</span>
                    {timing.description ? (
                      <span className="text-text-secondary text-xs">{timing.description}</span>
                    ) : null}
                  </div>
                  <div className="flex items-center gap-1 text-text-secondary text-xs">
                    <span>{formatTimingLabel(timing.timeInSeconds)}</span>
                    {activeTiming?.id === timing.id && <CheckIcon className="size-4 text-primary" />}
                  </div>
                </DropdownMenuItem>
              ))}
            </DropdownMenuSubContent>
          </DropdownMenuSub>
        )} */}
        {/* Субтитры */}
        {/* <DropdownMenuSub>
          <DropdownMenuSubTrigger>
            <span className="flex-1">Captions</span>
            <Badge variant="outline" className="rounded-sm">
              {selectedSubtitleLabel}
            </Badge>
          </DropdownMenuSubTrigger>
          <DropdownMenuSubContent>
            <DropdownMenuItem className="justify-between" onSelect={onSubtitlesToggle}>
              Off
              {!isSubtitlesActive && <CheckIcon />}
            </DropdownMenuItem>
            {mediaSubtitlesList.map((subtitleTrack) => {
              const isSelected = mediaSubtitlesShowing.some(
                (showingSubtitle) => showingSubtitle.label === subtitleTrack.label,
              );
              return (
                <DropdownMenuItem
                  key={`${subtitleTrack.kind}-${subtitleTrack.label}-${subtitleTrack.language}`}
                  className="justify-between"
                  onSelect={() => onShowSubtitleTrack(subtitleTrack)}
                >
                  {subtitleTrack.label}
                  {isSelected && <CheckIcon />}
                </DropdownMenuItem>
              );
            })}
            {mediaSubtitlesList.length === 0 && (
              <DropdownMenuItem disabled>No captions available</DropdownMenuItem>
            )}
          </DropdownMenuSubContent>
        </DropdownMenuSub> */}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

export { MediaPlayerSettings };
