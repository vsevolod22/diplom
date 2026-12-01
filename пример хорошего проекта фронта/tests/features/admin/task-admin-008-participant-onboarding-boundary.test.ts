import fs from 'node:fs';
import path from 'node:path';

const participantsSectionPath = path.join(
  process.cwd(),
  'src/features/admin/companies/detail/ui/AdminCompanyParticipantsSection.tsx',
);
const onboardingCardPath = path.join(
  process.cwd(),
  'src/features/admin/companies/detail/ui/AdminCompanyParticipantOnboardingCard.tsx',
);
const mutationsPath = path.join(process.cwd(), 'src/features/admin/companies/detail/mutations.ts');
const queriesPath = path.join(process.cwd(), 'src/features/admin/companies/detail/queries.ts');
const submitPath = path.join(process.cwd(), 'src/features/admin/companies/detail/submit.ts');
const openApiSchemaPath = path.join(process.cwd(), 'src/shared/api/schema/main.yaml');

describe('TASK-ADMIN-008 participant onboarding and member management boundary', () => {
  it('keeps onboarding on RHF + Zod with explicit default values and field arrays', () => {
    const source = fs.readFileSync(onboardingCardPath, 'utf8');

    expect(source).toContain('useFieldArray');
    expect(source).toContain('resolver: zodResolver(adminCompanyParticipantOnboardingFormSchema)');
    expect(source).toContain('defaultValues: adminCompanyParticipantOnboardingDefaultValues');
    expect(source).not.toContain("from 'zustand'");
  });

  it('keeps onboarding activity and membership writes inside query/mutation owners', () => {
    const mutationsSource = fs.readFileSync(mutationsPath, 'utf8');
    const queriesSource = fs.readFileSync(queriesPath, 'utf8');
    const submitSource = fs.readFileSync(submitPath, 'utf8');

    expect(mutationsSource).toContain('useMutation');
    expect(mutationsSource).toContain('usePatchApiV1CompanyUserCompanyIdUserId');
    expect(mutationsSource).toContain('useDeleteApiV1CompanyUserCompanyIdUserId');
    expect(mutationsSource).toContain('queryClient.setQueryData');
    expect(mutationsSource).not.toContain("from 'zustand'");
    expect(queriesSource).toContain("'participant-onboarding'");
    expect(submitSource).toContain('buildAdminCompanyParticipantUpdatePayload');
  });

  it('assembles onboarding, edit and delete flows inside the admin participants section only', () => {
    const source = fs.readFileSync(participantsSectionPath, 'utf8');

    expect(source).toContain("import { AdminCompanyParticipantOnboardingCard } from './AdminCompanyParticipantOnboardingCard';");
    expect(source).toContain("import { AdminCompanyParticipantEditDialog } from './AdminCompanyParticipantEditDialog';");
    expect(source).toContain("import { AdminCompanyParticipantDeleteDialog } from './AdminCompanyParticipantDeleteDialog';");
    expect(source).toContain('<AdminCompanyParticipantOnboardingCard companyId={company.id} />');
    expect(source).not.toContain('@/features/company');
    expect(source).not.toContain('@/features/help-center');
  });

  it('captures the request-level company-user contract expansion in OpenAPI', () => {
    const source = fs.readFileSync(openApiSchemaPath, 'utf8');

    expect(source).toContain('CompanyUserCreateDTO:');
    expect(source).toContain('format: email');
    expect(source).toContain('CompanyUserStatusDTO:');
    expect(source).toContain('title: Spec');
  });
});
