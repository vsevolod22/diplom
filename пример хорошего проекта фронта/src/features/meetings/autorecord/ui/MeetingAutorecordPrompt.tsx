import { CalendarClock, Radio } from 'lucide-react';
import { useMemo } from 'react';
import { useTranslation } from 'react-i18next';

import {
  Button,
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/shared/ui';

import type { MeetingAutorecordTriggerPayload } from '../model/meeting-autorecord-commands.service';

interface MeetingAutorecordPromptProps {
  open: boolean;
  payload: MeetingAutorecordTriggerPayload | null;
  onConfirm: () => void;
  onCancel: () => void;
  isStarting: boolean;
}

const formatScheduledStart = (value: string | undefined): string | null => {
  if (!value) {
    return null;
  }

  const date = new Date(value);
  if (Number.isNaN(date.getTime())) {
    return null;
  }

  return new Intl.DateTimeFormat('ru-RU', {
    day: '2-digit',
    month: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  }).format(date);
};

const getProviderLabel = (provider: string | undefined): string | null => {
  if (!provider) {
    return null;
  }

  if (provider === 'yandex') {
    return 'Yandex Calendar';
  }

  return provider;
};

export const MeetingAutorecordPrompt = ({
  open,
  payload,
  onConfirm,
  onCancel,
  isStarting,
}: MeetingAutorecordPromptProps) => {
  const { t } = useTranslation('meetings');
  const scheduledStart = useMemo(
    () => formatScheduledStart(payload?.scheduledStartAt),
    [payload?.scheduledStartAt],
  );
  const providerLabel = getProviderLabel(payload?.provider);

  return (
    <Dialog
      open={open}
      onOpenChange={(nextOpen) => {
        if (!nextOpen && !isStarting) {
          onCancel();
        }
      }}
    >
      <DialogContent
        className="w-[min(100%,calc(100vw-2rem))] max-w-[32rem] border-fill-quaternary bg-fill-primary p-0 shadow-[0_32px_80px_-28px_rgba(0,0,0,0.75)] light:bg-[#f6f6f6]"
        showCloseButton={!isStarting}
      >
        <div className="flex flex-col gap-5">
          <DialogHeader className="pr-8">
            <div className="flex items-center gap-5">
              <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary/10 text-primary ring-1 ring-primary/15">
                <CalendarClock className="size-5" />
              </span>
              <div className="min-w-0 flex-1">
                <DialogTitle className="text-2xl leading-8">
                  {t('recording.autorecord.prompt.title', {
                    defaultValue: 'Пора начать запись',
                  })}
                </DialogTitle>
                <DialogDescription className="mt-2 max-w-[22rem] text-sm leading-5">
                  {t('recording.autorecord.prompt.description', {
                    defaultValue: 'Начать запись встречи из календаря?',
                  })}
                </DialogDescription>
              </div>
            </div>
          </DialogHeader>
          <div className="grid gap-2.5 rounded-2xl border border-fill-quaternary bg-fill-secondary/55 p-3.5 light:bg-white/70">
            {scheduledStart ? (
              <div className="flex items-center justify-between gap-4 text-sm">
                <span className="text-text-secondary">
                  {t('recording.autorecord.prompt.scheduled_start_label', {
                    defaultValue: 'Начало',
                  })}
                </span>
                <span className="font-medium text-text-quaternary">{scheduledStart}</span>
              </div>
            ) : null}
            {providerLabel ? (
              <div className="flex items-center justify-between gap-4 text-sm">
                <span className="text-text-secondary">
                  {t('recording.autorecord.prompt.provider_label', {
                    defaultValue: 'Источник',
                  })}
                </span>
                <span className="inline-flex items-center gap-2 rounded-full bg-primary/10 px-2.5 py-1 font-medium text-primary">
                  <Radio className="size-3.5" />
                  {providerLabel}
                </span>
              </div>
            ) : null}
          </div>
          <DialogFooter className="gap-3 sm:justify-end">
            <Button variant="secondary" size="md" onClick={onCancel} disabled={isStarting}>
              {t('recording.autorecord.prompt.cancel', {
                defaultValue: 'Не сейчас',
              })}
            </Button>
            <Button size="md" onClick={onConfirm} disabled={isStarting}>
              {isStarting
                ? t('recording.autorecord.prompt.starting', {
                    defaultValue: 'Запускаем...',
                  })
                : t('recording.autorecord.prompt.confirm', {
                    defaultValue: 'Начать запись',
                  })}
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  );
};
