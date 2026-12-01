import { zodResolver } from '@hookform/resolvers/zod';
import { useDebounceValue } from '@/shared/hooks';
import { useEffect } from 'react';
import { Controller, useForm, useWatch } from 'react-hook-form';
import {
  Button,
  FormError,
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from '@/shared/ui';
import { AdminNotice } from '../../../../shared/ui/AdminNotice';
import { AdminSearchField } from '../../../../shared/ui/AdminSearchField';
import {
  ADMIN_APP_SUPPORT_OWNER_LABELS,
  adminAppSupportDefaultFilters,
  adminAppSupportFiltersSchema,
  type AdminAppSupportFilterOptions,
  type AdminAppSupportFilters,
} from '../../model/form/schema';

interface AdminSupportFiltersFormProps {
  activeFiltersCount: number;
  errorMessage?: string;
  filterOptions: AdminAppSupportFilterOptions;
  isPending?: boolean;
  onReset: () => void;
  onSubmit: (filters: AdminAppSupportFilters) => void;
  value: AdminAppSupportFilters;
}

const areAdminSupportFiltersEqual = (left: AdminAppSupportFilters, right: AdminAppSupportFilters) => {
  return (
    left.query === right.query &&
    left.status === right.status &&
    left.owner === right.owner &&
    left.company === right.company
  );
};

export const AdminSupportFiltersForm = ({
  activeFiltersCount,
  errorMessage,
  filterOptions,
  isPending = false,
  onReset,
  onSubmit,
  value,
}: AdminSupportFiltersFormProps) => {
  const form = useForm<AdminAppSupportFilters>({
    resolver: zodResolver(adminAppSupportFiltersSchema),
    defaultValues: value,
    mode: 'onBlur',
    reValidateMode: 'onBlur',
  });

  const {
    control,
    formState: { errors },
    getValues,
    register,
    reset,
  } = form;
  const watchedQuery = useWatch({ control, name: 'query' });
  const watchedStatus = useWatch({ control, name: 'status' });
  const watchedOwner = useWatch({ control, name: 'owner' });
  const watchedCompany = useWatch({ control, name: 'company' });
  const debouncedQuery = useDebounceValue(watchedQuery, 300);

  useEffect(() => {
    const currentValues = getValues();

    if (areAdminSupportFiltersEqual(currentValues, value)) {
      return;
    }

    reset(value, { keepDirtyValues: true });
  }, [getValues, reset, value]);

  useEffect(() => {
    const nextFilters: AdminAppSupportFilters = {
      query: debouncedQuery ?? '',
      status: watchedStatus ?? 'all',
      owner: watchedOwner ?? 'all',
      company: watchedCompany ?? 'all',
    };

    if (areAdminSupportFiltersEqual(nextFilters, value)) {
      return;
    }

    onSubmit(nextFilters);
  }, [debouncedQuery, onSubmit, value, watchedCompany, watchedOwner, watchedStatus]);

  const handleReset = () => {
    reset(adminAppSupportDefaultFilters);
    onReset();
  };

  return (
    <form
      className="space-y-5"
      onSubmit={(event) => {
        event.preventDefault();
      }}
    >
      <header className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-3xl font-semibold leading-8 text-text-quaternary lg:text-4xl lg:leading-10">
            Очередь обращений
          </h1>
        </div>
        <span className="rounded-full border border-fill-quaternary/70 bg-fill-secondary px-2.5 py-1 text-xs font-medium text-text-secondary">
          Активно фильтров: {activeFiltersCount}
        </span>
      </header>

      {errorMessage ? (
        <AdminNotice tone="warning">Справочник компаний загрузился не полностью: {errorMessage}</AdminNotice>
      ) : null}

      <div className="grid gap-3 lg:grid-cols-[minmax(0,1.15fr)_168px_176px_220px_auto]">
        <div className="min-w-0">
          <AdminSearchField
            id="admin-app-support-query"
            placeholder="Поиск: тема, компания, заявитель"
            disabled={isPending}
            inputGroupClassName="h-10 rounded-xl border border-fill-quaternary/70 bg-fill-primary shadow-none"
            className="text-sm font-medium text-text-quaternary placeholder:text-text-secondary"
            {...register('query')}
          />
          <FormError message={errors.query?.message} />
        </div>

        <div className="min-w-0">
          <Controller
            control={control}
            name="status"
            render={({ field }) => (
              <Select disabled={isPending} value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  size="sm"
                  className="rounded-xl border-fill-quaternary/70 bg-fill-primary text-sm font-medium text-text-quaternary shadow-none data-[placeholder]:text-text-secondary"
                >
                  <SelectValue placeholder="Статус" />
                </SelectTrigger>
                <SelectContent className="rounded-xl border border-fill-quaternary/70 bg-fill-primary">
                  <SelectItem value="all">Все статусы</SelectItem>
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

        <div className="min-w-0">
          <Controller
            control={control}
            name="owner"
            render={({ field }) => (
              <Select disabled={isPending} value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  size="sm"
                  className="rounded-xl border-fill-quaternary/70 bg-fill-primary text-sm font-medium text-text-quaternary shadow-none data-[placeholder]:text-text-secondary"
                >
                  <SelectValue placeholder="Ответственный" />
                </SelectTrigger>
                <SelectContent className="rounded-xl border border-fill-quaternary/70 bg-fill-primary">
                  <SelectItem value="all">Все ответственные</SelectItem>
                  <SelectItem value="unassigned">{ADMIN_APP_SUPPORT_OWNER_LABELS.unassigned}</SelectItem>
                  <SelectItem value="operations">{ADMIN_APP_SUPPORT_OWNER_LABELS.operations}</SelectItem>
                  <SelectItem value="success">{ADMIN_APP_SUPPORT_OWNER_LABELS.success}</SelectItem>
                  <SelectItem value="platform">{ADMIN_APP_SUPPORT_OWNER_LABELS.platform}</SelectItem>
                </SelectContent>
              </Select>
            )}
          />
          <FormError message={errors.owner?.message} />
        </div>

        <div className="min-w-0">
          <Controller
            control={control}
            name="company"
            render={({ field }) => (
              <Select disabled={isPending} value={field.value} onValueChange={field.onChange}>
                <SelectTrigger
                  size="sm"
                  className="rounded-xl border-fill-quaternary/70 bg-fill-primary text-sm font-medium text-text-quaternary shadow-none data-[placeholder]:text-text-secondary"
                >
                  <SelectValue placeholder="Компания" />
                </SelectTrigger>
                <SelectContent className="rounded-xl border border-fill-quaternary/70 bg-fill-primary">
                  <SelectItem value="all">Все компании</SelectItem>
                  {filterOptions.companies.map((company) => (
                    <SelectItem key={company.value} value={company.value}>
                      {company.label} · {company.count}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            )}
          />
          <FormError message={errors.company?.message} />
        </div>

        <div className="flex items-center lg:justify-end">
          <Button
            type="button"
            onClick={handleReset}
            disabled={isPending}
            variant="secondary"
            size="sm"
            className="h-8 rounded-lg px-2.5 text-xs font-semibold"
          >
            Сбросить
          </Button>
        </div>
      </div>
    </form>
  );
};
