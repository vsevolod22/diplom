import { useIsMobile } from '@/shared/hooks';
import { useEffect, useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { toast } from 'sonner';
import { useMeetingSummary } from '@/features/meetings';
import { useShareMeetingExport } from '../model/hooks/useShareMeetingExport';
import { ExportInsightsDialogContent } from './ExportInsightsDialogContent';
import { buildInitialForm, providersByTab } from './export-insights.constants';
import type { ExportFormState, ExportInsightsDialogProps, ExportTab, TodoOption } from './ExportInsightsDialog.types';

/**
 * Показывает диалог экспорта инсайтов встречи во внешние системы.
 * Принимает состояние открытия, данные встречи и callbacks отправки, возвращает JSX диалога.
 */
export const ExportInsightsDialog = ({
  trigger,
  meetingId,
  meetingTitle,
  meetingUrl,
  todoIds = [],
}: ExportInsightsDialogProps) => {
  const { t } = useTranslation('meetings');
  const isMobile = useIsMobile();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<ExportTab>('summary');
  const [formsByTab, setFormsByTab] = useState<Record<ExportTab, ExportFormState>>({
    summary: buildInitialForm('summary', meetingTitle, meetingUrl),
    transcript: buildInitialForm('transcript', meetingTitle, meetingUrl),
    todo: buildInitialForm('todo', meetingTitle, meetingUrl),
  });
  const { shareSummary, shareTranscript, shareTodo, isPending, errorMessage } = useShareMeetingExport();
  const { summary, isLoading: isSummaryLoading } = useMeetingSummary({ meetingId });
  useEffect(() => {
    setFormsByTab({
      summary: buildInitialForm('summary', meetingTitle, meetingUrl),
      transcript: buildInitialForm('transcript', meetingTitle, meetingUrl),
      todo: buildInitialForm('todo', meetingTitle, meetingUrl),
    });
  }, [meetingId, meetingTitle, meetingUrl]);

  useEffect(() => {
    const allowed = providersByTab[tab];
    setFormsByTab((prev) => {
      const current = prev[tab];
      if (allowed.includes(current.provider)) {
        return prev;
      }
      return {
        ...prev,
        [tab]: { ...current, provider: allowed[0] },
      };
    });
  }, [tab]);
  const todoOptions = useMemo<TodoOption[]>(() => {
    const fromSummary =
      summary?.to_do?.filter((item) => typeof item?.id === 'string' && Boolean(item.id.trim())) ?? [];
    if (fromSummary.length > 0) {
      return fromSummary.map((item, index) => ({
        id: (item.id as string).trim(),
        label:
          typeof item.content === 'string' && item.content.trim()
            ? item.content.trim()
            : `${t('edit_review.todo.title')} #${index + 1}`,
      }));
    }

    return todoIds
      .map((id, index) => {
        const trimmed = typeof id === 'string' ? id.trim() : '';
        if (!trimmed) {
          return null;
        }
        return {
          id: trimmed,
          label: `${t('edit_review.todo.title')} #${index + 1}`,
        };
      })
      .filter((item): item is TodoOption => Boolean(item));
  }, [summary?.to_do, t, todoIds]);

  const [selectedTodoIds, setSelectedTodoIds] = useState<string[]>(() =>
    todoIds.map((id) => (typeof id === 'string' ? id.trim() : '')).filter(Boolean),
  );
  useEffect(() => {
    if (todoOptions.length === 0) {
      setSelectedTodoIds([]);
      return;
    }

    setSelectedTodoIds((prev) => {
      const validPrev = prev.filter((id) => todoOptions.some((item) => item.id === id));
      if (validPrev.length > 0) {
        return validPrev;
      }
      return todoOptions.map((item) => item.id);
    });
  }, [todoOptions]);
  const currentForm = formsByTab[tab];
  const allowedProviders = providersByTab[tab];
  const hasTodos = todoOptions.length > 0;
  const isSubmitDisabled = useMemo(() => {
    if (!meetingId) {
      return true;
    }
    if (!currentForm.title.trim() || !currentForm.targetUrl.trim()) {
      return true;
    }
    if (tab === 'todo' && (!hasTodos || selectedTodoIds.length === 0)) {
      return true;
    }
    return isPending;
  }, [currentForm.targetUrl, currentForm.title, hasTodos, isPending, meetingId, selectedTodoIds.length, tab]);

  const updateForm = <K extends keyof ExportFormState>(key: K, value: ExportFormState[K]) => {
    setFormsByTab((prev) => ({
      ...prev,
      [tab]: {
        ...prev[tab],
        [key]: value,
      },
    }));
  };
  const handleSubmit = async () => {
    if (!meetingId) {
      toast.error(t('view.export.missing_id'));
      return;
    }

    const payloadBase = {
      meetingId,
      provider: allowedProviders.includes(currentForm.provider) ? currentForm.provider : allowedProviders[0],
      title: currentForm.title.trim(),
      targetUrl: currentForm.targetUrl.trim(),
    };

    if (!payloadBase.title || !payloadBase.targetUrl) {
      toast.error(t('view.export.fill_required'));
      return;
    }
    let success = false;
    if (tab === 'summary') {
      success = await shareSummary(payloadBase);
    } else if (tab === 'transcript') {
      success = await shareTranscript(payloadBase);
    } else {
      if (!hasTodos || selectedTodoIds.length === 0) {
        toast.error(t('view.export.no_tasks'));
        return;
      }
      const preparedIds = selectedTodoIds.filter((id) => typeof id === 'string' && id.trim());
      if (preparedIds.length === 0) {
        toast.error(t('view.export.no_tasks'));
        return;
      }
      success = await shareTodo({
        ...payloadBase,
        todoIds: preparedIds,
      });
    }

    if (success) {
      toast.success(t('view.export.success'));
      setOpen(false);
    } else if (errorMessage) {
      toast.error(errorMessage);
    } else {
      toast.error(t('view.export.fail'));
    }
  };
  const submitLabel = isPending ? t('view.export.submit_pending') : t('view.export.submit'); return (
    <ExportInsightsDialogContent
      trigger={trigger}
      t={t}
      isMobile={isMobile}
      open={open}
      tab={tab}
      currentForm={currentForm}
      allowedProviders={allowedProviders}
      hasTodos={hasTodos}
      isSummaryLoading={isSummaryLoading}
      todoOptions={todoOptions}
      selectedTodoIds={selectedTodoIds}
      isSubmitDisabled={isSubmitDisabled}
      submitLabel={submitLabel}
      onOpenChange={setOpen}
      onTabChange={setTab}
      onProviderChange={(value) => updateForm('provider', value)}
      onTitleChange={(value) => updateForm('title', value)}
      onTargetUrlChange={(value) => updateForm('targetUrl', value)}
      onTodoToggle={(todoId, checked) => setSelectedTodoIds((prev) => (checked ? Array.from(new Set([...prev, todoId])) : prev.filter((id) => id !== todoId)))}
      onSubmit={() => void handleSubmit()}
    />
  );
};
