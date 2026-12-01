import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import { Link, useNavigate } from 'react-router-dom';
import { ChevronLeft } from 'lucide-react';
import { Button, Skeleton } from '@/shared/ui';
import type { CompanyDTO } from '@/shared/api/kubb';
import { ADMIN_APP_ROUTE_PATHS } from '../../../../shared/config/route-paths';
import { AdminNotice } from '../../../../shared/ui/AdminNotice';
import { toast } from 'sonner';
import {
  useAdminAppDeleteCompanyMutation,
  useAdminAppUpdateCompanyLogoMutation,
  useAdminAppUpdateCompanyMutation,
} from '../../model/api/mutations';
import { useAdminAppCompanyDetailsQuery } from '../../model/api/queries';
import {
  createAdminCompanyProfileFormValues,
  useAdminCompanyProfileForm,
} from '../../model/form/use-admin-company-profile-form';
import {
  useAdminCompanyAnalytics,
  type AdminCompanyAnalyticsPeriod,
} from '../../model/read-model/use-admin-company-analytics';
import { resolveAdminAppCompanyStatus } from '../../model/company-status';
import { getAdminAppCompanyStatusLabel } from '../../ui/company-presentation';
import { AdminCompanyAnalyticsSection } from './AdminCompanyAnalyticsSection';
import {
  AdminCompanyParticipantsHeaderAction,
  AdminCompanyParticipantsManager,
} from './AdminCompanyParticipantsManager';
import { AdminCompanyProfileForm } from './AdminCompanyProfileForm';
import { AdminCompanySettingsSection } from './AdminCompanySettingsSection';

const STATUS_BADGE_CLASS_NAMES: Record<'active' | 'deleted' | 'frozen', string> = {
  active: 'bg-status-active text-white',
  deleted: 'bg-rose-500/15 text-rose-200',
  frozen: 'bg-status-frozen text-status-frozen-text',
};

const getDetailsStatusBadgeClassName = (company: Pick<CompanyDTO, 'is_delete'>) => {
  if (company.is_delete) {
    return STATUS_BADGE_CLASS_NAMES.deleted;
  }

  return resolveAdminAppCompanyStatus(company) === 'active'
    ? STATUS_BADGE_CLASS_NAMES.active
    : STATUS_BADGE_CLASS_NAMES.frozen;
};

const AdminCompanyDetailsSkeleton = () => {
  return (
    <main className="flex flex-col gap-10">
      <section className="flex flex-col gap-8">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <Skeleton className="h-8 w-64 rounded-lg bg-fill-quaternary/60 lg:h-10 lg:w-80" />
          <Skeleton className="h-10 w-28 rounded-xl bg-fill-quaternary/50" />
        </div>

        <div className="flex flex-col gap-6">
          <Skeleton className="h-5 w-36 rounded-md bg-fill-quaternary/40" />
          <div className="rounded-2xl border border-fill-quaternary/70 bg-background-secondary p-5 sm:p-6">
            <div className="flex flex-col gap-8">
              <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-8">
                <Skeleton className="size-32 rounded-[1.25rem] bg-fill-quaternary/60" />
                <div className="flex flex-1 flex-col gap-3">
                  <Skeleton className="h-7 w-40 rounded-lg bg-fill-quaternary/60" />
                  <div className="flex flex-col gap-2">
                    {Array.from({ length: 4 }).map((_, index) => (
                      <div key={index} className="flex items-center gap-2">
                        <Skeleton className="h-7 w-24 rounded-md bg-fill-quaternary/40" />
                        <Skeleton className="h-5 w-40 rounded bg-fill-quaternary/30" />
                      </div>
                    ))}
                  </div>
                </div>
              </div>

              <div className="flex flex-col gap-5">
                <div className="space-y-3">
                  <Skeleton className="h-5 w-40 rounded bg-fill-quaternary/40" />
                  <Skeleton className="h-12 w-full rounded-xl bg-fill-quaternary/30" />
                </div>
                <div className="space-y-3">
                  <Skeleton className="h-5 w-40 rounded bg-fill-quaternary/40" />
                  <Skeleton className="h-36 w-full rounded-xl bg-fill-quaternary/30" />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-6">
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-5 w-28 rounded-md bg-fill-quaternary/40" />
          <Skeleton className="h-10 w-44 rounded-xl bg-fill-quaternary/50" />
        </div>
        <div className="rounded-2xl border border-fill-quaternary/70 bg-background-secondary p-5 sm:p-6">
          <div className="space-y-5">
            <Skeleton className="h-10 w-full rounded-xl bg-fill-quaternary/30" />
            <Skeleton className="h-80 w-full rounded-2xl bg-fill-quaternary/20" />
          </div>
        </div>
      </section>

      <section className="flex flex-col gap-6">
        <Skeleton className="h-5 w-36 rounded-md bg-fill-quaternary/40" />
        <div className="rounded-2xl border border-fill-quaternary/70 bg-background-secondary p-5 sm:p-6">
          <div className="space-y-5">
            <Skeleton className="h-10 w-96 max-w-full rounded-xl bg-fill-quaternary/30" />
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              {Array.from({ length: 7 }).map((_, index) => (
                <div key={index} className="space-y-3 rounded-2xl p-4">
                  <Skeleton className="h-4 w-20 rounded bg-fill-quaternary/40" />
                  <Skeleton className="h-10 w-16 rounded-lg bg-fill-quaternary/40" />
                  <Skeleton className="h-3.5 w-full rounded bg-fill-quaternary/30" />
                  <Skeleton className="h-3.5 w-4/5 rounded bg-fill-quaternary/30" />
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>
    </main>
  );
};

interface AdminCompanyDetailsFeatureProps {
  companyId?: string;
}

const AdminCompanyDetailInvalidState = () => {
  return (
    <AdminNotice
      title="Некорректный идентификатор компании"
      tone="warning"
      size="lg"
      action={
        <Button asChild size="default" variant="secondary">
          <Link to={ADMIN_APP_ROUTE_PATHS.companies}>Вернуться в реестр</Link>
        </Button>
      }
    >
      Проверьте прямую ссылку и вернитесь к реестру компаний.
    </AdminNotice>
  );
};

export const AdminCompanyDetailsFeature = ({ companyId }: AdminCompanyDetailsFeatureProps) => {
  const navigate = useNavigate();
  const [isSaveSuccess, setSaveSuccess] = useState(false);
  const previousCompanyIdRef = useRef<string | null>(companyId ?? null);

  const { company, errorMessage, isError, isLoading, isRouteParamValid, refetch } =
    useAdminAppCompanyDetailsQuery(companyId);
  const [analyticsPeriod, setAnalyticsPeriod] = useState<AdminCompanyAnalyticsPeriod>('day');
  const {
    analyticsCards,
    isAnalyticsLoading,
    meetingsErrorMessage,
    statsErrorMessage,
    supportTicketsErrorMessage,
  } = useAdminCompanyAnalytics(company, analyticsPeriod);
  const {
    errorMessage: updateErrorMessage,
    isPending: isUpdatePending,
    reset: resetUpdateState,
    updateCompanyAsync,
  } = useAdminAppUpdateCompanyMutation();
  const {
    deleteCompanyAsync,
    errorMessage: deleteErrorMessage,
    isPending: isDeletePending,
    reset: resetDeleteState,
  } = useAdminAppDeleteCompanyMutation();
  const {
    errorMessage: logoUploadErrorMessage,
    isPending: isLogoUploading,
    isSuccess: isLogoUploadSuccess,
    reset: resetLogoUploadState,
    updateCompanyLogoAsync,
  } = useAdminAppUpdateCompanyLogoMutation();

  const form = useAdminCompanyProfileForm();
  const {
    formState: { isDirty },
    handleSubmit,
    reset,
  } = form;

  useEffect(() => {
    if (!company) {
      return;
    }

    const shouldKeepDirtyValues = previousCompanyIdRef.current === company.id;

    reset(
      createAdminCompanyProfileFormValues(company),
      shouldKeepDirtyValues ? { keepDirtyValues: true } : undefined,
    );
    setSaveSuccess(false);
    previousCompanyIdRef.current = company.id;
  }, [company, reset]);

  useEffect(() => {
    if (isDirty) {
      setSaveSuccess(false);
    }
  }, [isDirty]);

  const handleSave = handleSubmit(async (values) => {
    if (!company) {
      return;
    }

    resetUpdateState();
    setSaveSuccess(false);

    try {
      const updatedCompany = await updateCompanyAsync(company.id, {
        title: values.title.trim(),
        desc: (values.desc ?? '').trim(),
      });

      reset(createAdminCompanyProfileFormValues(updatedCompany));
      setSaveSuccess(true);
      toast.success('Изменения сохранены.');
    } catch {
      toast.error(updateErrorMessage ?? 'Не удалось сохранить изменения.');
    }
  });

  const handleDelete = async () => {
    if (!company) {
      return;
    }

    resetDeleteState();

    try {
      await deleteCompanyAsync(company.id);
      navigate(ADMIN_APP_ROUTE_PATHS.companies, { replace: true });
    } catch {
      // Ошибка показывается через deleteErrorMessage.
    }
  };

  const handleLogoUpload = async (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];

    if (!file || !company) {
      return;
    }

    resetLogoUploadState();

    try {
      await updateCompanyLogoAsync(company.id, file);
    } catch {
      toast.error(logoUploadErrorMessage ?? 'Не удалось загрузить логотип.');
    } finally {
      event.target.value = '';
    }
  };

  const isPageBusy = isUpdatePending || isDeletePending || isLogoUploading;
  const shouldRenderLoadingState = isLoading && !company;
  const shouldRenderErrorState = (isError || !company) && !shouldRenderLoadingState;

  return (
    <section className="xl:mx-auto flex w-full xl:max-w-300 flex-col gap-8 bg-background px-5 py-7 md:px-10 lg:px-12 xl:px-21 lg:py-10">
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h1 className="font-inter text-3xl font-semibold leading-8 text-text-quaternary lg:text-4xl lg:leading-10">
            Настройки компании
          </h1>
          <Button variant="ghost" size="default" onClick={() => navigate(-1)}>
            Назад
            <ChevronLeft className="h-4 w-4 rotate-180" />
          </Button>
        </div>
      </div>

      {!isRouteParamValid ? (
        <AdminCompanyDetailInvalidState />
      ) : shouldRenderLoadingState ? (
        <AdminCompanyDetailsSkeleton />
      ) : shouldRenderErrorState ? (
        <AdminNotice
          title="Не удалось открыть карточку компании"
          tone="error"
          size="lg"
          action={
            <Button
              type="button"
              onClick={() => {
                void refetch();
              }}
              size="default"
            >
              Повторить
            </Button>
          }
        >
          {errorMessage ?? 'Повторите загрузку карточки ещё раз.'}
        </AdminNotice>
      ) : company ? (
        <main className="flex flex-col gap-10">
          <AdminCompanySettingsSection title="Профиль компании">
            <AdminCompanyProfileForm
              company={company}
              deleteErrorMessage={deleteErrorMessage}
              form={form}
              isDeletePending={isDeletePending}
              isPageBusy={isPageBusy}
              isUpdatePending={isUpdatePending}
              profileStatusBadgeClassName={getDetailsStatusBadgeClassName(company)}
              profileStatusLabel={getAdminAppCompanyStatusLabel(company)}
              onDelete={handleDelete}
              onLogoUpload={handleLogoUpload}
              onSubmit={handleSave}
            />
          </AdminCompanySettingsSection>

          <AdminCompanySettingsSection
            title="Участники"
            action={<AdminCompanyParticipantsHeaderAction companyId={company.id} />}
          >
            <AdminCompanyParticipantsManager companyId={company.id} />
          </AdminCompanySettingsSection>

          <AdminCompanySettingsSection title="Аналитика компании">
            <AdminCompanyAnalyticsSection
              activePeriod={analyticsPeriod}
              analyticsCards={analyticsCards}
              isLoading={isAnalyticsLoading}
              meetingsErrorMessage={meetingsErrorMessage}
              onPeriodChange={setAnalyticsPeriod}
              statsErrorMessage={statsErrorMessage}
              supportTicketsErrorMessage={supportTicketsErrorMessage}
            />
          </AdminCompanySettingsSection>
        </main>
      ) : null}
    </section>
  );
};
