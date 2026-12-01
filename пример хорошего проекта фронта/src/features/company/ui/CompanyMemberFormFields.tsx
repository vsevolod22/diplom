import { useController, useFormContext } from 'react-hook-form';
import { useTranslation } from 'react-i18next';

import {
  FormError,
  Input,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { getFormRootErrorMessage, translateFormErrorMessage } from '@/shared/utils';
import {
  companyMemberRoleOptions,
  type CompanyMemberFormValues,
} from '../model/form/company-member-form';

interface CompanyMemberFormFieldsProps {
  disabled?: boolean;
  readOnlyIdentity?: boolean;
  roleDisabled?: boolean;
}

/**
 * Отображает поля формы участника компании.
 * @param disabled Флаг блокировки полей во время отправки.
 * @param readOnlyIdentity Флаг режима только для чтения у имени и адреса почты.
 * @param roleDisabled Флаг блокировки выбора роли без отключения остальных редактируемых полей.
 * @returns Набор полей формы и сообщения об ошибках.
 */
export const CompanyMemberFormFields = ({
  disabled = false,
  readOnlyIdentity = false,
  roleDisabled = false,
}: CompanyMemberFormFieldsProps) => {
  const { t } = useTranslation('company');
  const {
    control,
    register,
    formState: { errors },
  } = useFormContext<CompanyMemberFormValues>();

  const { field: roleField } = useController({
    control,
    name: 'role',
  });

  const translateError = (message: unknown) => translateFormErrorMessage(message, t);
  const rootErrorMessage = translateFormErrorMessage(getFormRootErrorMessage(errors.root), t);
  const isRoleDisabled = disabled || roleDisabled;

  return (
    <div className="flex flex-col gap-6">
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label className="font-medium text-xs leading-4">{t('form.full_name')}</label>
          <Input
            placeholder={t('form.full_name_placeholder')}
            {...register('full_name')}
            error={translateError(errors.full_name?.message)}
            readOnly={readOnlyIdentity}
            disabled={disabled}
            visualDisabled={readOnlyIdentity}
            tabIndex={readOnlyIdentity ? -1 : undefined}
          />
        </div>
        <div className="flex flex-col gap-2">
          <label className="font-medium text-xs leading-4">{t('form.corporate_email')}</label>
          <Input
            placeholder={t('form.corporate_email_placeholder')}
            type="email"
            {...register('email')}
            error={translateError(errors.email?.message)}
            readOnly={readOnlyIdentity}
            disabled={disabled}
            visualDisabled={readOnlyIdentity}
            tabIndex={readOnlyIdentity ? -1 : undefined}
          />
        </div>
      </div>
      <div className="grid gap-4 md:grid-cols-2">
        <div className="flex flex-col gap-2">
          <label className="font-medium text-xs leading-4">{t('form.position')}</label>
          <Input
            placeholder={t('form.position_placeholder')}
            {...register('spec')}
            error={translateError(errors.spec?.message)}
            disabled={disabled}
          />
        </div>
        <div className="flex flex-col gap-2">
          <label className="font-medium text-xs leading-4">{t('form.role')}</label>
          <Select value={roleField.value} onValueChange={roleField.onChange} disabled={isRoleDisabled}>
            <SelectTrigger className="h-11 rounded-xl border border-fill-quaternary bg-fill-primary px-3 font-semibold text-sm text-text-tertiary">
              <SelectValue placeholder={t('form.role_placeholder')} />
            </SelectTrigger>
            <SelectContent>
              {companyMemberRoleOptions.map((option: CompanyMemberFormValues['role']) => (
                <SelectItem key={option} value={option}>
                  {t(`roles.${option}`, { ns: 'global' })}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
          <FormError message={translateError(errors.role?.message)} />
        </div>
      </div>
      <FormError message={rootErrorMessage} />
    </div>
  );
};
