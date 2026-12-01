import type { CompanyDTO } from '@/shared/api/kubb';
import { cn, getInitials } from '@/shared/utils';
import { buildAvatarCacheBustedUrl, normalizeAvatarUrl } from '@/shared/utils/avatarCache';
import { useEffect, useMemo, useRef, useState, type ChangeEvent } from 'react';
import { formatAdminAppDateTime } from '../../../../shared/lib/format-date-time';
import { AdminCompanyLogoPicker } from '../../ui/AdminCompanyLogoPicker';
import { getAdminAppCompanyMembersCount } from '../../ui/company-presentation';
import { getAdminCompanyRepositoryPresentation } from '../../model/utils/company-repository';

interface AdminCompanyProfileSummaryProps {
  company: CompanyDTO;
  statusBadgeClassName: string;
  statusLabel: string;
  isLogoUploading: boolean;
  isPageBusy: boolean;
  onLogoUpload: (event: ChangeEvent<HTMLInputElement>) => void | Promise<void>;
}

type AdminCompanyLogoVersionAware = CompanyDTO & {
  __logoVersion?: number;
};

export const AdminCompanyProfileSummary = ({
  company,
  statusBadgeClassName,
  statusLabel,
  isLogoUploading,
  isPageBusy,
  onLogoUpload,
}: AdminCompanyProfileSummaryProps) => {
  const versionAwareCompany = company as AdminCompanyLogoVersionAware;
  const companyInitials = getInitials(company.title) || 'CO';
  const companyMembersCount = getAdminAppCompanyMembersCount(company);
  const repository = useMemo(() => getAdminCompanyRepositoryPresentation(company), [company]);
  const logoBaseUrl = useMemo(() => normalizeAvatarUrl(company.image_url) || null, [company.image_url]);
  const logoVersionSeed =
    typeof versionAwareCompany.__logoVersion === 'number' ? versionAwareCompany.__logoVersion : 0;
  const [logoVersion, setLogoVersion] = useState(() => (logoBaseUrl ? Date.now() : 0));
  const previousLogoBaseUrlRef = useRef<string | null>(logoBaseUrl);
  const previousLogoVersionSeedRef = useRef<number>(logoVersionSeed);

  useEffect(() => {
    if (!logoBaseUrl) {
      previousLogoBaseUrlRef.current = null;
      previousLogoVersionSeedRef.current = 0;
      setLogoVersion((prev) => (prev === 0 ? prev : 0));
      return;
    }

    const baseChanged = previousLogoBaseUrlRef.current !== logoBaseUrl;
    const versionSeedChanged = previousLogoVersionSeedRef.current !== logoVersionSeed;

    if (!baseChanged && !versionSeedChanged) {
      return;
    }

    previousLogoBaseUrlRef.current = logoBaseUrl;
    previousLogoVersionSeedRef.current = logoVersionSeed;
    setLogoVersion(logoVersionSeed || Date.now());
  }, [logoBaseUrl, logoVersionSeed]);

  const logoUrl = useMemo(() => {
    if (!logoBaseUrl) {
      return null;
    }

    const version = logoVersion || Date.now();
    return buildAvatarCacheBustedUrl(logoBaseUrl, version);
  }, [logoBaseUrl, logoVersion]);
  const metaItems = [
    { key: 'Статус', value: statusLabel, accent: true },
    { key: 'Дата создания', value: formatAdminAppDateTime(company.created_at) },
    { key: 'Кол.во участников', value: String(companyMembersCount) },
    { key: 'ID', value: company.id, breakAll: true },
  ];

  return (
    <div className="flex flex-col gap-5 sm:flex-row sm:items-center sm:gap-8">
      <AdminCompanyLogoPicker
        alt={company.title}
        disabled={isPageBusy}
        imageUrl={logoUrl}
        initials={companyInitials}
        isLoading={isLogoUploading}
        onFileChange={onLogoUpload}
      />

      <div className="flex flex-col gap-2.5 text-sm text-text-secondary">
        <p className="text-base font-semibold text-text-quaternary sm:text-lg">{company.title}</p>
        <div className="flex flex-col gap-1.5">
          {metaItems.map((item) => (
            <div key={item.key} className="flex flex-wrap items-center gap-2">
              <span className="mt-px font-semibold text-text-tertiary text-xs uppercase tracking-wide">
                {item.key}
              </span>
              {item.accent ? (
                <span
                  className={cn(
                    'inline-flex items-center rounded-md px-2 py-0.75 font-bold text-xs leading-4',
                    statusBadgeClassName,
                  )}
                >
                  {item.value}
                </span>
              ) : (
                <span
                  className={cn('text-sm text-text-secondary font-semibold', item.breakAll && 'break-all')}
                >
                  {item.value}
                </span>
              )}
            </div>
          ))}
          <div className="flex flex-wrap items-center gap-2">
            <span className="mt-px font-semibold text-text-tertiary text-xs uppercase tracking-wide">
              Git
            </span>
            {repository.href ? (
              <a
                href={repository.href}
                target="_blank"
                rel="noreferrer"
                className="break-all font-semibold text-primary text-sm underline-offset-4 hover:underline"
              >
                {repository.label}
              </a>
            ) : (
              <span className="break-all font-semibold text-sm text-text-secondary">{repository.label}</span>
            )}
            {repository.isPlaceholder ? (
              <span className="rounded-full bg-button-secondary px-2 py-0.5 text-[11px] font-semibold text-text-tertiary">
                Временная ссылка
              </span>
            ) : null}
          </div>
        </div>
      </div>
    </div>
  );
};
