import type { TFunction } from 'i18next';

type AskAiWidgetTab = 'chat' | 'threads';

type ResolveAskAiWidgetSessionLabelsParams = {
  activeTab: AskAiWidgetTab;
  title?: string;
};

export const resolveAskAiWidgetSessionLabels = (
  t: TFunction<'ai-chat'>,
  { activeTab, title }: ResolveAskAiWidgetSessionLabelsParams,
) => ({
  headerTitle: title ?? t('widget.title'),
  headerActionLabel: activeTab === 'threads' ? t('widget.tabs.chat') : t('widget.tabs.threads'),
  newChatLabel: t('widget.new_chat'),
  copySuccessLabel: t('widget.copy_success', { defaultValue: 'Текст успешно скопирован' }),
});

export const resolveAiChatHeaderLabels = (t: TFunction<'ai-chat'>) => ({
  closeLabel: t('widget.close'),
});

export const resolveAiChatMessagesPaneLabels = (t: TFunction<'ai-chat'>) => ({
  emptyTitle: t('widget.empty.title'),
  typingLabel: t('widget.typing', { defaultValue: 'AI печатает...' }),
  connectingLabel: t('widget.connecting'),
  connectionLostLabel: t('widget.connection_lost'),
  reloadLabel: t('widget.reload'),
});

export const resolveAiChatActionButtonsLabels = (t: TFunction<'ai-chat'>) => ({
  copyLabel: t('widget.copy'),
  copiedLabel: t('widget.copied', { defaultValue: 'Скопировано' }),
  retryLabel: t('widget.try_again'),
  newChatLabel: t('widget.new_chat'),
});

export const resolveAiChatInputLabels = (t: TFunction<'ai-chat'>) => ({
  inputPlaceholder: t('widget.input_placeholder'),
});

export const resolveAiChatThreadsPaneLabels = (t: TFunction<'ai-chat'>) => ({
  titleLabel: t('widget.threads.title'),
  loadingLabel: t('widget.threads.loading'),
  emptyLabel: t('widget.threads.empty'),
  formatThreadLabel: (index: number) => t('widget.threads.item', { index }),
});
