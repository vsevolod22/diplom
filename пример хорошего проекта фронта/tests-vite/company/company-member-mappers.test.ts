import { mapCompanyDtoToCompany } from '@/features/company/model/mappers/company-member.mappers';
import type { CompanyDTO } from '@/shared/api/kubb/types';

const buildCompanyDto = (imageUrl: CompanyDTO['image_url']): CompanyDTO => ({
  id: '11111111-1111-4111-8111-111111111111',
  title: 'АвтоБриф',
  desc: 'Команда платформы и внутренних инструментов',
  is_delete: false,
  created_at: '2026-03-24T10:00:00.000Z',
  creator_id: '22222222-2222-4222-8222-222222222222',
  image_url: imageUrl,
  members: null,
});

describe('mapCompanyDtoToCompany', () => {
  it('парсит и нормализует логотип компании из ответа бекенда', () => {
    const company = mapCompanyDtoToCompany(buildCompanyDto(' https:/cdn.example.com/company-logo.png '));

    expect(company.image_url).toBe('https://cdn.example.com/company-logo.png');
  });

  it('не прокидывает пустой логотип в доменную модель', () => {
    const company = mapCompanyDtoToCompany(buildCompanyDto(''));

    expect(company.image_url).toBeUndefined();
  });
});
