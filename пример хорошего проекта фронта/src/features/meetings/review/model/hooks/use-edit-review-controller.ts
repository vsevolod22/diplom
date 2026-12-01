import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import type { CSSProperties } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { toast } from 'sonner';
import { useTranslation } from 'react-i18next';

import {
  createMeetingSummaryCacheData,
  meetingSummaryQueryOptions,
  selectMeetingSummaryResponse,
  type MeetingSummaryResponse,
  useUpdateMeetingSummary,
} from '@/features/meetings/core';
import { blockNoteThemeVariables } from '../constants/blocknote-theme';
import type { EditReviewFormValues } from '../form/edit-review-form.control';
import {
  buildSummaryRequestPayload,
  computeSummarySnapshot,
  groupTranscriptForSubmit,
  mapBaselineToForm,
  resetSummaryFromBaseline,
  serializeSummarySnapshot,
  serializeTranscriptRows,
} from '../services/edit-review-snapshots';

import type { UseEditReviewDataParams } from './use-edit-review-data';
import {
  buildTranscriptBaselineState,
  normalizeEditReviewFormValues,
} from '../modules/edit-review-controller-state';
import { useEditReviewData } from './use-edit-review-data';
import { useEditReviewForm } from './use-edit-review-form';
import { useReviewEditing } from './use-review-editing';
import { useSummaryEditor } from './use-summary-editor';
import { useTranscriptRows } from './use-transcript-rows';
import { useBlockNoteTheme } from './use-blocknote-theme';

interface UseEditReviewControllerParams extends UseEditReviewDataParams {
  onSuccess?: () => void;
  isSavingExternal?: boolean;
  initialEditing?: boolean;
  exitEditModeOnSave?: boolean;
}

/**
 * Оркеструет редактирование обзора встречи: форма, редактор, транскрипт и сохранение.
 * @param meetingId ID встречи для загрузки/сохранения данных.
 * @param projectId ID проекта (пробрасывается в данные).
 * @param enabled Флаг загрузки данных.
 * @param onSuccess Колбек после успешного сохранения.
 * @param isSavingExternal Внешний флаг сохранения (добавляется к локальному).
 * @param initialEditing Открывать сразу в режиме редактирования.
 * @param exitEditModeOnSave Выходить из редактирования после успешного сохранения.
 * Возвращает форму, редактор, статусы, dirty-флаги, сбросы и данные загрузки.
 */
export const useEditReviewController = ({
  meetingId,
  projectId,
  enabled = true,
  onSuccess,
  isSavingExternal = false,
  initialEditing = false,
  exitEditModeOnSave = true,
}: UseEditReviewControllerParams) => {
  const { t } = useTranslation('meetings');
  const queryClient = useQueryClient();
  const dataState = useEditReviewData({ meetingId, projectId, enabled });
  const summary = dataState.summary ?? null;
  const { form, todoFields, appendTodo, removeTodo } = useEditReviewForm(summary);
  const { transcriptRows, transcriptSource, onTranscriptChange, applyTranscriptBaseline } =
    useTranscriptRows(summary);
  const { isEditing, startEditing, finishEditing } = useReviewEditing();
  const editor = useSummaryEditor(summary);
  const resolvedTheme = useBlockNoteTheme();
  // Кеширует CSS переменные темы для BlockNote.
  const blockNoteThemeStyles = useMemo(() => blockNoteThemeVariables as CSSProperties, []);

  const { updateSummaryAsync, isPending: isUpdatingSummary } = useUpdateMeetingSummary();
  // Флаг доступности редактирования.
  const canEdit = Boolean(meetingId);
  // Опции запроса summary для инвалидации и чтения кэша.
  const summaryQueryOptions = useMemo(
    () => (meetingId ? meetingSummaryQueryOptions(meetingId) : null),
    [meetingId],
  );
  const summaryQueryKey = summaryQueryOptions?.queryKey;
  const initialBaselineState = useMemo(() => buildTranscriptBaselineState(summary), [summary]);
  const latestBaselineRef = useRef<MeetingSummaryResponse | null>(summary);
  const baselineFingerprintRef = useRef<string | null>(JSON.stringify(summary));
  const syncedMeetingIdRef = useRef<string | null>(null);

  // Автовключение/выключение режима редактирования при монтировании.
  useEffect(() => {
    if (!initialEditing) {
      return;
    }
    startEditing();
    return () => {
      finishEditing();
    };
  }, [finishEditing, initialEditing, startEditing]);

  // Читает базовый summary из кэша или из последнего снимка запроса.
  const readInitialSummaryData = useCallback(() => {
    const cachedSummary = summaryQueryKey
      ? selectMeetingSummaryResponse(queryClient.getQueryData(summaryQueryKey))
      : null;
    return cachedSummary ?? dataState.summary ?? null;
  }, [dataState.summary, queryClient, summaryQueryKey]);

  const [initialSummarySnapshot, setInitialSummarySnapshot] = useState<string>(() =>
    serializeSummarySnapshot(summary),
  );
  const [currentSummarySnapshot, setCurrentSummarySnapshot] = useState<string>(() =>
    serializeSummarySnapshot(summary),
  );
  const [initialTranscriptSnapshot, setInitialTranscriptSnapshot] = useState<string>(() =>
    serializeTranscriptRows(initialBaselineState.rows),
  );

  const applySummaryBaseline = useCallback(
    (baseline?: MeetingSummaryResponse | null) => {
      const normalizedBaseline = baseline ?? null;
      latestBaselineRef.current = normalizedBaseline;
      form.reset(mapBaselineToForm(normalizedBaseline));
      applyTranscriptBaseline(normalizedBaseline);
      if (editor) {
        resetSummaryFromBaseline(editor, normalizedBaseline);
      }

      const summarySnapshot = serializeSummarySnapshot(normalizedBaseline);
      const transcriptBaselineState = buildTranscriptBaselineState(normalizedBaseline);
      setInitialSummarySnapshot(summarySnapshot);
      setCurrentSummarySnapshot(summarySnapshot);
      setInitialTranscriptSnapshot(serializeTranscriptRows(transcriptBaselineState.rows));
    },
    [applyTranscriptBaseline, editor, form],
  );

  useEffect(() => {
    if (!editor) {
      return;
    }

    resetSummaryFromBaseline(editor, latestBaselineRef.current);
    setCurrentSummarySnapshot(serializeSummarySnapshot(latestBaselineRef.current));
  }, [editor]);

  // Отслеживает изменения редактора и обновляет текущий снапшот summary.
  useEffect(() => {
    if (!editor) {
      setCurrentSummarySnapshot(initialSummarySnapshot);
      return;
    }

    const computeSnapshot = () => computeSummarySnapshot(editor);

    setCurrentSummarySnapshot(computeSnapshot());
    const unsubscribe = editor.onChange(() => {
      setCurrentSummarySnapshot(computeSnapshot());
    });
    return () => unsubscribe();
  }, [editor, initialSummarySnapshot, serializeSummarySnapshot]);

  const isSummaryDirty = initialSummarySnapshot !== currentSummarySnapshot;

  const currentTranscriptSnapshot = useMemo(
    () => serializeTranscriptRows(transcriptRows),
    [serializeTranscriptRows, transcriptRows],
  );
  // Флаги грязности транскрипта и todo.
  const isTranscriptDirty = initialTranscriptSnapshot !== currentTranscriptSnapshot;
  const isTodoDirty = form.formState.isDirty;
  const hasLocalChanges = isSummaryDirty || isTranscriptDirty || isTodoDirty;

  useEffect(() => {
    if (!enabled || !meetingId) {
      syncedMeetingIdRef.current = null;
      baselineFingerprintRef.current = 'null';
      latestBaselineRef.current = null;
      applySummaryBaseline(null);
      finishEditing();
      return;
    }

    const incomingSummary = dataState.summary ?? null;
    const isMeetingChanged = syncedMeetingIdRef.current !== meetingId;

    if (incomingSummary === null) {
      if (isMeetingChanged) {
        baselineFingerprintRef.current = 'null';
        latestBaselineRef.current = null;
        applySummaryBaseline(null);
      }
      return;
    }

    const incomingFingerprint = JSON.stringify(incomingSummary);
    const shouldApply = isMeetingChanged || !hasLocalChanges;

    syncedMeetingIdRef.current = meetingId;
    if (!shouldApply || baselineFingerprintRef.current === incomingFingerprint) {
      return;
    }

    baselineFingerprintRef.current = incomingFingerprint;
    applySummaryBaseline(incomingSummary);
  }, [applySummaryBaseline, dataState.summary, enabled, finishEditing, hasLocalChanges, meetingId]);

  // Флаг сохранения (внешний или локальный).
  // Не блокируем UI на время сохранения — используется только внешнее состояние.
  const isSaving = isSavingExternal || isUpdatingSummary;

  // Отправляет данные формы: формирует payload, сохраняет summary и тосты.
  const onSubmit = useCallback(
    async (values: EditReviewFormValues) => {
      if (!meetingId) {
        toast.error(t('edit_review.summary.not_ready'));
        return false;
      }

      if (dataState.isSummaryTooEarly) {
        toast.info(t('edit_review.summary.processing'));
        return false;
      }

      const normalizedValues = normalizeEditReviewFormValues(values);
      const transcriptPayload = groupTranscriptForSubmit(transcriptRows, transcriptSource);
      const payload = buildSummaryRequestPayload(
        normalizedValues,
        editor,
        transcriptPayload.length ? transcriptPayload : null,
      );

      try {
        const response = await updateSummaryAsync(meetingId, payload);
        const normalizedSummary = (response as MeetingSummaryResponse) ?? null;
        if (normalizedSummary) {
          baselineFingerprintRef.current = JSON.stringify(normalizedSummary);
          applySummaryBaseline(normalizedSummary);
          if (summaryQueryKey) {
            queryClient.setQueryData(summaryQueryKey, createMeetingSummaryCacheData(normalizedSummary));
          }
        }
        toast.success(t('edit_review.summary.save_success'));
        onSuccess?.();
        return true;
      } catch (error) {
        console.error('Failed to update summary', error);
        toast.error(t('edit_review.summary.save_error'));
        return false;
      }
    },
    [
      applySummaryBaseline,
      dataState.isSummaryTooEarly,
      editor,
      meetingId,
      onSuccess,
      queryClient,
      summaryQueryKey,
      t,
      transcriptRows,
      transcriptSource,
      updateSummaryAsync,
    ],
  );

  // Обёртка submit для закрытия режима редактирования по флагу.
  const handleSubmitInternal = useCallback(
    async (values: EditReviewFormValues) => {
      const isSuccess = await onSubmit(values);
      if (isSuccess && exitEditModeOnSave) {
        finishEditing();
      }
      return isSuccess;
    },
    [exitEditModeOnSave, finishEditing, onSubmit],
  );

  // Подготовленный handleSubmit для диалога.
  const handleSubmitDialog = useMemo(
    () => form.handleSubmit(handleSubmitInternal),
    [form, handleSubmitInternal],
  );

  // Сохраняет изменения через форму.
  const saveChanges = useCallback(async () => {
    await form.handleSubmit(handleSubmitInternal)();
  }, [form, handleSubmitInternal]);

  // Сбрасывает summary к базовой версии.
  const resetSummaryChanges = useCallback(() => {
    if (!editor) {
      return;
    }
    resetSummaryFromBaseline(editor, readInitialSummaryData());
  }, [editor, readInitialSummaryData]);

  // Сбрасывает транскрипт к базовой версии.
  const resetTranscriptChanges = useCallback(() => {
    const baselineState = buildTranscriptBaselineState(readInitialSummaryData());
    applyTranscriptBaseline(readInitialSummaryData());
    setInitialTranscriptSnapshot(serializeTranscriptRows(baselineState.rows));
  }, [applyTranscriptBaseline, readInitialSummaryData]);

  // Сбрасывает todo-список к базовой версии.
  const resetTodoChanges = useCallback(() => {
    const baseline = readInitialSummaryData();
    form.reset(mapBaselineToForm(baseline));
  }, [form, readInitialSummaryData]);

  return {
    form,
    todoFields,
    appendTodo,
    removeTodo,
    transcriptRows,
    onTranscriptChange,
    isEditing,
    startEditing,
    finishEditing,
    editor,
    resolvedTheme,
    blockNoteThemeStyles,
    canEdit,
    projectId: projectId ?? null,
    isSaving,
    handleSubmitDialog,
    saveChanges,
    isSummaryDirty,
    isTranscriptDirty,
    isTodoDirty,
    resetSummaryChanges,
    resetTranscriptChanges,
    resetTodoChanges,
    ...dataState,
  };
};

export type EditReviewController = ReturnType<typeof useEditReviewController>;
