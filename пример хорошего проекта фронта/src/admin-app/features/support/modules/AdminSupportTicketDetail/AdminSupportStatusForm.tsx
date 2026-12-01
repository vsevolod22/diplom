import { zodResolver } from '@hookform/resolvers/zod';
import { useEffect, useRef } from 'react';
import type { ReactNode } from 'react';
import { Controller, useForm } from 'react-hook-form';
import {
  Button,
  FormError,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
  Textarea,
} from '@/shared/ui';
import { AdminNotice } from '../../../../shared/ui/AdminNotice';
import { useAdminSupportTicketService } from '../../model/api/support-ticket.service';
import { applyAdminAppSupportStatusServerErrors } from '../../model/form/submit';
import {
  ADMIN_APP_SUPPORT_OWNER_LABELS,
  adminAppSupportStatusUpdateFormSchema,
  createAdminAppSupportStatusFormDefaultValues,
  type AdminAppSupportStatusUpdateFormValues,
  type AdminAppSupportTicket,
} from '../../model/form/schema';

interface AdminSupportStatusFormProps {
  actionsSlot?: ReactNode;
  onSaved?: (ticket: AdminAppSupportTicket) => void;
  ticket: AdminAppSupportTicket;
}

export const AdminSupportStatusForm = ({ actionsSlot, onSaved, ticket }: AdminSupportStatusFormProps) => {
  const previousTicketIdRef = useRef(ticket.id);
  const form = useForm<AdminAppSupportStatusUpdateFormValues>({
    resolver: zodResolver(adminAppSupportStatusUpdateFormSchema),
    defaultValues: createAdminAppSupportStatusFormDefaultValues(ticket),
    mode: 'onSubmit',
    reValidateMode: 'onBlur',
  });

  const {
    clearErrors,
    control,
    formState: { errors },
    handleSubmit,
    reset,
    setError,
    register,
  } = form;

  const { isUpdateTicketSuccess, isUpdatingTicket, resetUpdateTicket, updateTicket } =
    useAdminSupportTicketService();

  useEffect(() => {
    const nextValues = createAdminAppSupportStatusFormDefaultValues(ticket);
    const shouldKeepDirtyValues = previousTicketIdRef.current === ticket.id;

    reset(nextValues, shouldKeepDirtyValues ? { keepDirtyValues: true } : undefined);
    resetUpdateTicket();
    previousTicketIdRef.current = ticket.id;
  }, [reset, resetUpdateTicket, ticket]);

  return (
    <form
      className="space-y-4"
      onSubmit={handleSubmit(async (values) => {
        clearErrors();

        try {
          const updatedTicket = await updateTicket({ ticketId: ticket.id, values });
          reset(createAdminAppSupportStatusFormDefaultValues(updatedTicket));
          onSaved?.(updatedTicket);
        } catch (error) {
          applyAdminAppSupportStatusServerErrors({
            error,
            fallbackMessage: 'Не удалось обновить статус обращения.',
            setError,
          });
        }
      })}
    >
      <div className="grid gap-4 md:grid-cols-2">
        <div className="space-y-2">
          <div className="text-sm font-medium text-text-tertiary">Статус</div>
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <Select disabled={isUpdatingTicket} value={field.value} onValueChange={field.onChange}>
                <SelectTrigger className="border-fill-quaternary/70 bg-fill-primary text-text-quaternary">
                  <SelectValue placeholder="Выберите статус" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="new">Новое</SelectItem>
                  <SelectItem value="in_progress">В работе</SelectItem>
                  <SelectItem value="waiting_company">Ждём клиента</SelectItem>
                  <SelectItem value="resolved">Решено</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
          <FormError message={errors.status?.message} />
        </div>

        <div className="space-y-2">
          <div className="text-sm font-medium text-text-tertiary">Команда поддержки</div>
          <Controller
            control={control}
            name="owner"
            render={({ field }) => (
              <Select disabled={isUpdatingTicket} value={field.value} onValueChange={field.onChange}>
                <SelectTrigger className="border-fill-quaternary/70 bg-fill-primary text-text-quaternary">
                  <SelectValue placeholder="Выберите команду" />
                </SelectTrigger>
                <SelectContent>
                  <SelectItem value="unassigned">{ADMIN_APP_SUPPORT_OWNER_LABELS.unassigned}</SelectItem>
                  <SelectItem value="operations">{ADMIN_APP_SUPPORT_OWNER_LABELS.operations}</SelectItem>
                  <SelectItem value="success">{ADMIN_APP_SUPPORT_OWNER_LABELS.success}</SelectItem>
                  <SelectItem value="platform">{ADMIN_APP_SUPPORT_OWNER_LABELS.platform}</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
          <FormError message={errors.owner?.message} />
          <p className="text-xs leading-5 text-text-secondary">
            Поле необязательное. Если команда ещё не определена, можно оставить значение «Без ответственного».
          </p>
        </div>
      </div>

      <div className="space-y-2">
        <label className="text-sm font-medium text-text-tertiary" htmlFor="admin-app-support-detail-note">
          Комментарий к обновлению
        </label>
        <Textarea
          id="admin-app-support-detail-note"
          rows={4}
          placeholder="Коротко зафиксируйте следующее действие или итог решения"
          disabled={isUpdatingTicket}
          className="border border-fill-quaternary/70 bg-fill-primary text-text-quaternary placeholder:text-text-secondary"
          {...register('note')}
        />
        <FormError message={errors.note?.message} />
        <p className="text-xs leading-5 text-text-secondary">
          Комментарий добавится в историю обращения после сохранения статуса.
        </p>
      </div>

      {errors.root?.server?.message ? (
        <AdminNotice tone="error">{errors.root.server.message}</AdminNotice>
      ) : null}

      {isUpdateTicketSuccess ? <AdminNotice tone="success">Статус обращения обновлён.</AdminNotice> : null}

      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={isUpdatingTicket} size="md">
          {isUpdatingTicket ? 'Сохраняем…' : 'Сохранить статус'}
        </Button>
        {actionsSlot}
      </div>
    </form>
  );
};
