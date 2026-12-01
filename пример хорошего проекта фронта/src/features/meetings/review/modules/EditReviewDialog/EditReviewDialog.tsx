import { Button, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from '@/shared/ui';
import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';
import { useEditReviewController } from '../../model/hooks/use-edit-review-controller';
import { EditReviewTabs, type TabValue } from '../EditReviewTabs/EditReviewTabs';

export interface EditReviewDialogProps {
  meetingId?: string | null;
  projectId?: string | null;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onSave: () => void;
  onContinueTooEarly?: () => void;
  isSaving?: boolean;
}

/**
 * Открывает диалог редактирования review встречи с переключением между вкладками.
 * @returns JSX диалога редактирования review и действий сохранения/сброса.
 */
export const EditReviewDialog = ({
  meetingId,
  projectId,
  open,
  onOpenChange,
  onSave,
  onContinueTooEarly,
  isSaving = false,
}: EditReviewDialogProps) => {
  const { t } = useTranslation('meetings');
  const controller = useEditReviewController({
    meetingId,
    projectId,
    enabled: open,
    onSuccess: onSave,
    isSavingExternal: isSaving,
    initialEditing: true,
    exitEditModeOnSave: false,
  });
  // Хранит активную вкладку review внутри диалога.
  const [activeTab, setActiveTab] = useState<TabValue>('summary');

  // Показывает кнопку сброса только для вкладки с несохранёнными изменениями.
  const isResetVisible = useMemo(() => {
    if (activeTab === 'summary') {
      return controller.isSummaryDirty;
    }
    if (activeTab === 'transcript') {
      return controller.isTranscriptDirty;
    }
    return controller.isTodoDirty;
  }, [activeTab, controller.isSummaryDirty, controller.isTodoDirty, controller.isTranscriptDirty]);

  // Сбрасывает изменения только для активной вкладки review.
  const handleReset = () => {
    if (activeTab === 'summary') {
      controller.resetSummaryChanges();
      return;
    }
    if (activeTab === 'transcript') {
      controller.resetTranscriptChanges();
      return;
    }
    controller.resetTodoChanges();
  };

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="flex w-full max-w-4xl flex-col gap-7 overflow-hidden border-fill-quaternary bg-background md:h-200">
        <DialogHeader>
          <DialogTitle className="lg:text-2xl">{t('edit_review.title')}</DialogTitle>
        </DialogHeader>
        <div className="flex min-h-0 flex-1 flex-col">
          <form onSubmit={controller.handleSubmitDialog} className="flex min-h-0 flex-1 flex-col gap-6">
            <EditReviewTabs
              controller={controller}
              allowEditing
              forceEditing
              scrollContext="dialog"
              value={activeTab}
              onTabChange={setActiveTab}
            />

            <DialogFooter className="flex shrink-0 flex-col gap-3 pt-2 sm:flex-row sm:items-center sm:justify-end">
              {isResetVisible && (
                <Button
                  type="button"
                  variant="ghost"
                  className="sm:mr-auto"
                  onClick={handleReset}
                  disabled={controller.isSaving}
                >
                  {t('edit_review.reset')}
                </Button>
              )}
              {controller.isSummaryTooEarly ? (
                <Button
                  type="button"
                  disabled={controller.isSaving}
                  onClick={() => {
                    if (onContinueTooEarly) {
                      onContinueTooEarly();
                      return;
                    }
                    onOpenChange(false);
                  }}
                >
                  {t('edit_review.summary.continue_processing')}
                </Button>
              ) : (
                <Button type="submit" disabled={controller.isSaving}>
                  {controller.isSaving ? t('edit_review.saving') : t('edit_review.save')}
                </Button>
              )}
            </DialogFooter>
          </form>
        </div>
      </DialogContent>
    </Dialog>
  );
};

export default EditReviewDialog;
