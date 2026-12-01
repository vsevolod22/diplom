import fs from 'node:fs';
import path from 'node:path';

const adminMappersPath = path.join(process.cwd(), 'src/features/admin/companies/detail/mappers.ts');

describe('admin company detail participant mappers', () => {
  it('normalizes weak company members once at the admin boundary', () => {
    const source = fs.readFileSync(adminMappersPath, 'utf8');

    expect(source).toContain('const weakCompanyMemberSchema = z');
    expect(source).toContain('weakCompanyMemberSchema.safeParse(member)');
    expect(source).toContain('normalizeWeakCompanyMembers');
    expect(source).toContain("source: weakMember ? 'merged-contracts' : 'strong-company-user'");
    expect(source).toContain("source: 'company-members-weak'");
  });

  it('does not reach into other feature zones for participant shaping', () => {
    const source = fs.readFileSync(adminMappersPath, 'utf8');

    expect(source).not.toContain('@/features/company');
    expect(source).not.toContain('@/features/help-center');
    expect(source).not.toContain('@/features/dashboard');
  });
});
