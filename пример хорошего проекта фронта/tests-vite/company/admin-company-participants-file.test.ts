import { describe, expect, it } from 'vitest';
import { parseAdminCompanyParticipantsFileText } from '../../src/admin-app/features/companies/model/utils/company-participants-file';

describe('parseAdminCompanyParticipantsFileText', () => {
  it('парсит CSV с заголовками и сохраняет роль/флаги', () => {
    const result = parseAdminCompanyParticipantsFileText(
      [
        'email;spec;role;is_admin',
        'lead@autobrief.test;Руководитель;admin;true',
        'member@autobrief.test;Аналитик;user;false',
      ].join('\n'),
    );

    expect(result.warnings).toEqual([]);
    expect(result.entries).toEqual([
      {
        line: 2,
        email: 'lead@autobrief.test',
        spec: 'Руководитель',
        role: 'admin',
        is_admin: true,
        admin: undefined,
      },
      {
        line: 3,
        email: 'member@autobrief.test',
        spec: 'Аналитик',
        role: 'user',
        is_admin: false,
        admin: undefined,
      },
    ]);
  });

  it('использует порядок колонок по умолчанию и предупреждает о битых строках', () => {
    const result = parseAdminCompanyParticipantsFileText(
      ['person.one@autobrief.test;Дизайнер;user;false', 'broken-row', 'person.two@autobrief.test'].join('\n'),
    );

    expect(result.entries).toEqual([
      {
        line: 1,
        email: 'person.one@autobrief.test',
        spec: 'Дизайнер',
        role: 'user',
        is_admin: false,
        admin: undefined,
      },
      {
        line: 3,
        email: 'person.two@autobrief.test',
        spec: undefined,
        role: undefined,
        is_admin: undefined,
        admin: undefined,
      },
    ]);
    expect(result.warnings).toContain('Строка 2: пропущена из-за некорректного email.');
  });
});
