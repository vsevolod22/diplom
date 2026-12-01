import { EditTable } from '@/shared/ui';
import * as Editable from '@/shared/ui/Editable/Editable';
import { cn } from '@/shared/utils';
import { useCallback } from 'react';
import { useTranslation } from 'react-i18next';
import { formatTranscriptRange } from '../../model/mappers/transcript';
import type { TranscriptRowProps } from './TranscriptTab';

/**
 * Рендерит мобильную карточку строки транскрипта с inline-редактированием speaker/text.
 * @returns Compact layout для small screens с подсветкой выбранной цитаты.
 */
export const TranscriptMobileRow = ({
  row,
  isEditable,
  isHighlighted,
  onTranscriptChange,
}: TranscriptRowProps) => {
  const { t } = useTranslation('meetings');

  return (
    <div
      data-quote-block-id={row.id}
      className={cn(
        'rounded-2xl border border-fill-tertiary bg-fill-primary p-3 flex flex-col gap-2',
        isHighlighted && 'outline outline-1 outline-primary/50',
      )}
    >
      <div className="flex items-center justify-between text-xs text-text-secondary">
        <span className="font-semibold uppercase tracking-wide">
          {formatTranscriptRange(row.start, row.end)}
        </span>
        <span>{t('edit_review.transcript.chunk', { number: row.chunkNumber + 1 })}</span>
      </div>
      <div className="flex flex-col gap-1">
        {isEditable ? (
          <Editable.Root
            value={row.speaker}
            onSubmit={(value: string) =>
              onTranscriptChange(row.id, {
                speaker: value.trim() || t('edit_review.transcript.speaker_fallback'),
              })
            }
            placeholder={t('edit_review.transcript.speaker_placeholder')}
            className="flex flex-col gap-1"
          >
            <Editable.Area>
              <Editable.Preview className="text-sm font-semibold text-text-tertiary" />
              <Editable.Input className="rounded-lg border border-fill-tertiary bg-fill-primary px-2 py-1 text-sm text-text-tertiary outline-none focus-visible:ring-2 focus-visible:ring-primary" />
            </Editable.Area>
          </Editable.Root>
        ) : (
          <span className="text-sm font-semibold text-text-tertiary">{row.speaker}</span>
        )}
      </div>
      {isEditable ? (
        <textarea
          value={row.text}
          onChange={(event) => onTranscriptChange(row.id, { text: event.target.value })}
          placeholder={t('edit_review.transcript.text_placeholder')}
          className="min-h-20 w-full resize-none rounded-xl border border-fill-tertiary bg-fill-secondary px-3 py-2 text-sm leading-relaxed text-text-tertiary outline-none focus-visible:ring-2 focus-visible:ring-primary"
        />
      ) : (
        <p className="rounded-xl border border-fill-tertiary bg-fill-secondary px-3 py-2 text-sm leading-relaxed text-text-tertiary">
          {row.text}
        </p>
      )}
    </div>
  );
};

/**
 * Рендерит desktop-строку транскрипта внутри `EditTable`.
 * @returns Табличную строку с editable speaker/text и сохранением высоты textarea.
 */
export const TranscriptDesktopRow = ({
  row,
  isEditable,
  isHighlighted,
  onTranscriptChange,
}: TranscriptRowProps) => {
  const { t } = useTranslation('meetings');

  const resizeTextarea = useCallback((element?: HTMLTextAreaElement | null) => {
    if (!element) {
      return;
    }
    element.style.height = '0px';
    element.style.height = `${element.scrollHeight}px`;
  }, []);

  return (
    <EditTable.Row
      data-quote-block-id={row.id}
      className={cn(isHighlighted && 'outline outline-1 outline-primary/50')}
    >
      <EditTable.Cell>
        <span className="text-xs font-semibold uppercase tracking-wide text-text-secondary">
          {formatTranscriptRange(row.start, row.end)}
        </span>
      </EditTable.Cell>
      <EditTable.Cell>
        {isEditable ? (
          <Editable.Root
            value={row.speaker}
            onSubmit={(value: string) =>
              onTranscriptChange(row.id, {
                speaker: value.trim() || t('edit_review.transcript.speaker_fallback'),
              })
            }
            placeholder={t('edit_review.transcript.speaker_placeholder')}
            className="flex w-full flex-col gap-1"
          >
            <Editable.Area className="w-full">
              <Editable.Preview className="min-h-10 rounded-lg border border-fill-tertiary bg-fill-primary px-3 py-2 text-sm font-semibold text-text-tertiary" />
              <Editable.Input asChild>
                <input className="w-full rounded-lg border border-fill-tertiary bg-fill-primary px-3 py-2 text-sm font-semibold text-text-tertiary outline-none focus-visible:ring-2 focus-visible:ring-primary" />
              </Editable.Input>
            </Editable.Area>
          </Editable.Root>
        ) : (
          <span className="text-sm font-semibold text-text-tertiary">{row.speaker}</span>
        )}
      </EditTable.Cell>
      <EditTable.Cell>
        {isEditable ? (
          <Editable.Root
            value={row.text}
            onSubmit={(value: string) =>
              onTranscriptChange(row.id, {
                text: value || row.text,
              })
            }
            placeholder={t('edit_review.transcript.text_placeholder')}
            className="flex w-full flex-col gap-1"
          >
            <Editable.Area className="min-h-20 w-full">
              <Editable.Preview className="min-h-20 w-full whitespace-pre-wrap break-words rounded-lg border border-fill-tertiary bg-fill-primary px-3 py-2 text-sm leading-relaxed text-text-tertiary" />
              <Editable.Input asChild>
                <textarea
                  ref={resizeTextarea}
                  onFocus={(event) => resizeTextarea(event.currentTarget)}
                  onInput={(event) => resizeTextarea(event.currentTarget)}
                  className="min-h-20 w-full resize-none overflow-hidden rounded-lg border border-fill-tertiary bg-fill-primary px-3 py-2 text-sm leading-relaxed text-text-tertiary outline-none focus-visible:ring-2 focus-visible:ring-primary"
                  style={{ minWidth: '100%', width: '100%', display: 'block' }}
                />
              </Editable.Input>
            </Editable.Area>
          </Editable.Root>
        ) : (
          <span className="text-sm text-text-tertiary whitespace-pre-wrap break-words">{row.text}</span>
        )}
      </EditTable.Cell>
    </EditTable.Row>
  );
};
