import type { CompanyDTO } from '@/shared/api/kubb';

const ADMIN_COMPANY_REPOSITORY_FIELDS = [
  'git_url',
  'git_link',
  'github_url',
  'repo_url',
  'repository_url',
  'workspace_url',
] as const;

const ADMIN_COMPANY_MOCK_REPOSITORY_BASE_URL = 'https://example.com/git';

export interface AdminCompanyRepositoryPresentation {
  href: string | null;
  isPlaceholder: boolean;
  label: string;
}

const normalizeRepositoryValue = (value: unknown) => {
  if (typeof value !== 'string') {
    return null;
  }

  const normalized = value.trim();

  return normalized.length > 0 ? normalized : null;
};

const createCompanyRepositorySlug = (company: Pick<CompanyDTO, 'id' | 'title'>) => {
  const normalizedTitle = company.title
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');

  const fallbackSlug = company.id.slice(0, 8);

  return normalizedTitle || `company-${fallbackSlug}`;
};

export const getAdminCompanyRepositoryPresentation = (
  company: Pick<CompanyDTO, 'id' | 'title'>,
): AdminCompanyRepositoryPresentation => {
  const companyRecord = company as Record<string, unknown>;

  for (const field of ADMIN_COMPANY_REPOSITORY_FIELDS) {
    const repositoryValue = normalizeRepositoryValue(companyRecord[field]);

    if (repositoryValue) {
      return {
        href: repositoryValue,
        isPlaceholder: false,
        label: repositoryValue,
      };
    }
  }

  const slug = createCompanyRepositorySlug(company);
  const mockRepositoryUrl = `${ADMIN_COMPANY_MOCK_REPOSITORY_BASE_URL}/${slug}`;

  return {
    href: null,
    isPlaceholder: true,
    label: mockRepositoryUrl,
  };
};
