import { Button, Checkbox, Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger, InputGroup, InputGroupInput, RadioGroup, RadioGroupItem, Tabs, TabsContent, TabsList, TabsTrigger } from '@/shared/ui';
import { Drawer, DrawerClose, DrawerContent, DrawerHeader, DrawerTitle, DrawerTrigger } from '@/shared/ui/Drawer/Drawer';
import { cn } from '@/shared/utils';
import { X } from 'lucide-react';
import type { TFunction } from 'i18next';
import type { ReactNode } from 'react';
import type { ShareProvider } from '../model/hooks/useShareMeetingExport';
import { providerLabel, tabTriggerClass } from './export-insights.constants';
import type { ExportFormState, ExportTab, TodoOption } from './ExportInsightsDialog.types';

interface ExportInsightsDialogContentProps {
  trigger: ReactNode;
  t: TFunction<'meetings'>;
  isMobile: boolean;
  open: boolean;
  tab: ExportTab;
  currentForm: ExportFormState;
  allowedProviders: ShareProvider[];
  hasTodos: boolean;
  isSummaryLoading: boolean;
  todoOptions: TodoOption[];
  selectedTodoIds: string[];
  isSubmitDisabled: boolean;
  submitLabel: string;
  onOpenChange: (value: boolean) => void;
  onTabChange: (value: ExportTab) => void;
  onProviderChange: (value: ShareProvider) => void;
  onTitleChange: (value: string) => void;
  onTargetUrlChange: (value: string) => void;
  onTodoToggle: (todoId: string, checked: boolean) => void;
  onSubmit: () => void;
}

/**
 * Отрисовывает содержимое шагов диалога экспорта инсайтов встречи.
 * Принимает состояние wizard и callbacks шагов, возвращает JSX контента диалога.
 */
export const ExportInsightsDialogContent = ({
  trigger,
  t,
  isMobile,
  open,
  tab,
  currentForm,
  allowedProviders,
  hasTodos,
  isSummaryLoading,
  todoOptions,
  selectedTodoIds,
  isSubmitDisabled,
  submitLabel,
  onOpenChange,
  onTabChange,
  onProviderChange,
  onTitleChange,
  onTargetUrlChange,
  onTodoToggle,
  onSubmit,
}: ExportInsightsDialogContentProps) => {
  const form = (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <p className="font-medium text-text-tertiary">{t('view.export.service_label')}</p>
        <RadioGroup value={currentForm.provider} onValueChange={(value) => onProviderChange(value as ShareProvider)} className="gap-3">
          {allowedProviders.map((provider) => (
            <label key={provider} className="flex items-center gap-3 text-text-primary">
              <RadioGroupItem value={provider} id={`export-${tab}-${provider}`} />
              <span className="font-medium text-base">{providerLabel[provider]}</span>
            </label>
          ))}
        </RadioGroup>
      </div>
      <div className="flex flex-col gap-2">
        <p className="font-medium text-text-tertiary">{t('view.export.document_title')}</p>
        <InputGroup className="h-11 rounded-xl bg-background border border-border">
          <InputGroupInput
            placeholder={t('view.export.title_placeholder')}
            className="bg-transparent text-foreground font-medium"
            value={currentForm.title}
            onChange={(event) => onTitleChange(event.target.value)}
          />
        </InputGroup>
      </div>
      <div className="flex flex-col gap-2">
        <p className="font-medium text-text-tertiary">{t('view.export.link_label')}</p>
        <InputGroup className="h-11 rounded-xl bg-background border border-border">
          <InputGroupInput
            placeholder="https://..."
            className="bg-transparent text-foreground font-medium"
            value={currentForm.targetUrl}
            onChange={(event) => onTargetUrlChange(event.target.value)}
          />
        </InputGroup>
      </div>
      {tab === 'todo' && (
        <div className="flex flex-col gap-2">
          <p className="font-medium text-text-tertiary">{t('edit_review.todo.title')}</p>
          {isSummaryLoading ? (
            <p className="text-sm text-text-secondary">{t('edit_review.todo.loading')}</p>
          ) : !hasTodos ? (
            <p className="text-sm text-text-secondary">{t('edit_review.todo.no_items')}</p>
          ) : (
            <div className="flex flex-col gap-3">
              {todoOptions.map((todo) => (
                <label key={todo.id} className="flex items-center gap-3 text-text-primary">
                  <Checkbox
                    checked={selectedTodoIds.includes(todo.id)}
                    onCheckedChange={(checked) => onTodoToggle(todo.id, Boolean(checked))}
                  />
                  <span className="font-medium text-base">{todo.label}</span>
                </label>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );

  const tabs = (
    <Tabs value={tab} onValueChange={(value) => onTabChange(value as ExportTab)} className="flex flex-col gap-6">
      <div className="flex flex-wrap items-end justify-between border-fill-quaternary border-b">
        <TabsList className="flex h-auto flex-wrap gap-4 bg-transparent p-0">
          <TabsTrigger value="summary" className={tabTriggerClass}>
            {t('edit_review.tabs.summary')}
          </TabsTrigger>
          <TabsTrigger value="transcript" className={tabTriggerClass}>
            {t('edit_review.tabs.transcript')}
          </TabsTrigger>
          <TabsTrigger value="todo" className={tabTriggerClass}>
            {t('edit_review.tabs.todo')}
          </TabsTrigger>
        </TabsList>
      </div>
      <TabsContent value="summary" className="m-0">
        {form}
      </TabsContent>
      <TabsContent value="transcript" className="m-0">
        {form}
      </TabsContent>
      <TabsContent value="todo" className="m-0">
        {form}
      </TabsContent>
    </Tabs>
  );

  if (isMobile) {
    return (
      <Drawer open={open} onOpenChange={onOpenChange}>
        <DrawerTrigger asChild>{trigger}</DrawerTrigger>
        <DrawerContent className="border border-fill-quaternary bg-fill-primary">
          <DrawerHeader className="flex flex-row items-center justify-between px-5 py-4">
            <DrawerTitle className="font-semibold text-lg">{t('view.export.dialog_title')}</DrawerTitle>
            <DrawerClose asChild>
              <Button variant="ghost" size="icon" className="size-6 text-text-tertiary">
                <X className="size-5" />
              </Button>
            </DrawerClose>
          </DrawerHeader>
          <div className="px-5 pb-6 pt-2 flex flex-col gap-6">
            {tabs}
            <Button className="h-12 w-full text-base font-semibold" type="button" disabled={isSubmitDisabled} onClick={onSubmit}>
              {submitLabel}
            </Button>
          </div>
        </DrawerContent>
      </Drawer>
    );
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogTrigger asChild>{trigger}</DialogTrigger>
      <DialogContent className={cn('max-w-xl space-y-10 rounded-3xl border border-fill-quaternary bg-background px-8 py-8')}>
        <DialogHeader className="text-left">
          <DialogTitle className="font-semibold text-3xl text-text-quaternary leading-9">
            {t('view.export.dialog_title')}
          </DialogTitle>
        </DialogHeader>
        {tabs}
        <DialogFooter className="mb-0 flex gap-3">
          <Button type="button" className="ml-auto px-5 py-2.5 font-semibold text-on-primary text-sm" disabled={isSubmitDisabled} onClick={onSubmit}>
            {submitLabel}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
};
