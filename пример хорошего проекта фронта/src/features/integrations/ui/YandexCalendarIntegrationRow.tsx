import { useMemo, useState } from 'react';
import { useTranslation } from 'react-i18next';

import Yandex360Icon from '@/shared/assets/integration/yandex360.svg?react';
import { Button, Input } from '@/shared/ui';
import {
  AccordionContent,
  AccordionItem,
  AccordionTrigger,
} from '@/shared/ui/Accordion/Accordion';

import type { ProjectIntegrationDefinition } from '@/features/integrations/model/types/integration';
import type { YandexCalendarIntegrationState } from '@/features/integrations/model/hooks/use-yandex-calendar-integration';

import { IntegrationLogo } from './IntegrationLogo';

interface YandexCalendarIntegrationRowProps {
  definition: ProjectIntegrationDefinition;
  integration: YandexCalendarIntegrationState;
  onSaved: () => void;
  readOnly?: boolean;
}

export const YandexCalendarIntegrationRow = ({
  definition,
  integration,
  onSaved,
  readOnly = false,
}: YandexCalendarIntegrationRowProps) => {
  const { t } = useTranslation('project');
  const [code, setCode] = useState('');

  const normalizedCode = useMemo(() => code.replace(/\s/g, '').trim(), [code]);

  const handleAuthorize = async () => {
    if (readOnly) {
      return;
    }

    await integration.openAuthorizePage();
  };

  const handleSubmitCode = async () => {
    if (readOnly || !normalizedCode) {
      return;
    }

    const success = await integration.submitCode(normalizedCode);
    if (success) {
      setCode('');
      onSaved();
    }
  };

  const handleDisconnect = async () => {
    if (readOnly) {
      return;
    }

    const success = await integration.disconnect();
    if (success) {
      onSaved();
    }
  };

  const statusMessage = integration.isConnected
    ? integration.externalAccountId
      ? t('integrations.yandex_calendar.connected_as', {
          defaultValue: 'Подключено: {{account}}',
          account: integration.externalAccountId,
        })
      : t('integrations.yandex_calendar.connected', {
          defaultValue: 'Подключено',
        })
    : integration.isChecking
      ? t('integrations.status.checking', { defaultValue: 'Проверяем подключение...' })
      : t('integrations.yandex_calendar.disconnected', {
          defaultValue: 'Календарь ещё не подключен.',
        });

  const helperMessage = integration.actionErrorMessage ?? integration.statusErrorMessage;

  return (
    <AccordionItem
      value={definition.id}
      className="rounded-3xl border-none md:bg-fill-primary/95 md:light:bg-[#f6f6f6]"
    >
      <AccordionTrigger
        className="px-1 hover:no-underline focus-visible:no-underline"
        chevronDirection="right"
      >
        <div className="flex w-full items-center justify-between gap-3 pr-2">
          <div className="flex items-center gap-3">
            <IntegrationLogo
              label={definition.logo?.label ?? definition.title.charAt(0)}
              className={definition.logo?.className}
              icon={Yandex360Icon}
            />
            <div className="flex flex-col gap-0.5 text-left">
              <p className="font-inter font-semibold text-base text-text-quaternary leading-6 md:text-lg">
                {definition.title}
              </p>
              {definition.description ? (
                <p className="text-sm text-text-secondary">{definition.description}</p>
              ) : null}
              <p className="text-sm text-text-secondary">{statusMessage}</p>
              {helperMessage ? <p className="text-sm text-danger">{helperMessage}</p> : null}
            </div>
          </div>
        </div>
      </AccordionTrigger>

      <AccordionContent className="border-fill-tertiary/40 border-t px-4 pt-4 pb-5 md:px-6 md:pb-6">
        <div className="flex flex-col gap-4">
          <p className="text-sm text-text-secondary">
            {t('integrations.yandex_calendar.instructions', {
              defaultValue:
                'Откройте страницу доступа Яндекса, скопируйте код подтверждения и вставьте его здесь.',
            })}
          </p>

          {!integration.isConnected ? (
            <>
              <div className="flex flex-wrap gap-3">
                <Button
                  type="button"
                  size="md"
                  onClick={() => void handleAuthorize()}
                  disabled={readOnly || integration.isBusy}
                >
                  {integration.isAuthorizing
                    ? t('integrations.yandex_calendar.authorizing', { defaultValue: 'Открываем...' })
                    : t('integrations.yandex_calendar.authorize', {
                        defaultValue: 'Открыть доступ Яндекса',
                      })}
                </Button>
                {integration.authorizeContext?.redirect_uri ? (
                  <span className="text-xs text-text-secondary self-center break-all">
                    {integration.authorizeContext.redirect_uri}
                  </span>
                ) : null}
              </div>

              <div className="flex flex-col gap-3">
                <span className="text-sm font-medium text-text-quaternary">
                  {t('integrations.yandex_calendar.code_label', {
                    defaultValue: 'Код подтверждения',
                  })}
                </span>
                <Input
                  value={normalizedCode}
                  onChange={(event) => setCode(event.target.value)}
                  disabled={readOnly || integration.isBusy}
                  autoComplete="one-time-code"
                  autoCapitalize="none"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder={t('integrations.yandex_calendar.code_placeholder', {
                    defaultValue: 'Введите код подтверждения',
                  })}
                  className="max-w-md font-mono tracking-[0.08em]"
                />
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="md"
                    onClick={() => void handleSubmitCode()}
                    disabled={readOnly || integration.isBusy || !normalizedCode}
                  >
                    {integration.isSubmittingCode
                      ? t('integrations.yandex_calendar.submitting', {
                          defaultValue: 'Подключаем...',
                        })
                      : t('integrations.yandex_calendar.submit_code', { defaultValue: 'Подтвердить код' })}
                  </Button>
                </div>
              </div>
            </>
          ) : (
            <div className="flex items-center justify-between gap-3">
              <div className="text-sm text-text-secondary">
                {t('integrations.yandex_calendar.sync_hint', {
                  defaultValue:
                    'Новые события Яндекс Календаря автоматически попадут в проект календаря.',
                })}
              </div>
              {!readOnly ? (
                <Button
                  type="button"
                  variant="destructive"
                  size="md"
                  disabled={integration.isBusy}
                  onClick={() => void handleDisconnect()}
                >
                  {integration.isDisconnecting
                    ? t('integrations.actions.saving', { defaultValue: 'Сохраняем...' })
                    : t('integrations.actions.disconnect', { defaultValue: 'Отключить' })}
                </Button>
              ) : null}
            </div>
          )}

          {integration.statusErrorMessage ? (
            <div className="flex justify-end">
              <button
                type="button"
                onClick={() => {
                  void integration.refetchStatus();
                }}
                className="text-sm text-text-secondary underline underline-offset-2"
              >
                {t('actions.retry', { defaultValue: 'Повторить' })}
              </button>
            </div>
          ) : null}
        </div>
      </AccordionContent>
    </AccordionItem>
  );
};
