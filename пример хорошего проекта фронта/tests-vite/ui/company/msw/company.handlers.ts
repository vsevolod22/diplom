import { http, HttpResponse } from 'msw';

import {
  authenticationReadUsersApiV1AuthUsersQueryResponseSchema,
  companyMembersAddUsersToCompanyApiV1CompanyUserCompanyIdAddUsersMutationRequestSchema,
  companyMembersAddUsersToCompanyApiV1CompanyUserCompanyIdAddUsersMutationResponseSchema,
  companyMembersDeleteCompanyUserApiV1CompanyUserCompanyIdUserIdMutationResponseSchema,
  companyMembersGetListCompanyUserApiV1CompanyUserCompanyIdQueryResponseSchema,
  companyMembersPatchCompanyUserApiV1CompanyUserCompanyIdUserIdMutationRequestSchema,
  companyMembersPatchCompanyUserApiV1CompanyUserCompanyIdUserIdMutationResponseSchema,
  companiesGetOneCompanyApiV1CompanyCompanyIdQueryResponseSchema,
} from '../../../../src/shared/api/kubb';
import {
  addCompanyMemberToScenario,
  deleteCompanyMemberFromScenario,
  getCompanyScenario,
  updateCompanyMemberInScenario,
} from './company.scenario';

const TEST_API_BASE_URL = 'http://localhost';

export const companyHandlers = [
  http.get(`${TEST_API_BASE_URL}/api/v1/company/:company_id/`, ({ params }) => {
    const scenario = getCompanyScenario();

    if (params.company_id !== scenario.company.id) {
      return HttpResponse.json({ detail: 'Компания не найдена' }, { status: 404 });
    }

    const response = companiesGetOneCompanyApiV1CompanyCompanyIdQueryResponseSchema.parse(scenario.company);

    return HttpResponse.json(response);
  }),

  http.get(`${TEST_API_BASE_URL}/api/v1/auth/users/`, ({ request }) => {
    const scenario = getCompanyScenario();
    const url = new URL(request.url);
    const search = url.searchParams.get('q')?.trim().toLowerCase() ?? '';
    const limit = Number(url.searchParams.get('limit') ?? scenario.lookupUsers.count);

    const filteredUsers = search
      ? scenario.lookupUsers.data.filter((user) => {
          const email = user.email?.toLowerCase() ?? '';
          const fullName = user.full_name?.toLowerCase() ?? '';
          return email.includes(search) || fullName.includes(search);
        })
      : scenario.lookupUsers.data;

    const response = authenticationReadUsersApiV1AuthUsersQueryResponseSchema.parse({
      data: filteredUsers.slice(0, limit),
      count: filteredUsers.length,
    });

    return HttpResponse.json(response);
  }),

  http.get(`${TEST_API_BASE_URL}/api/v1/company-user/:company_id/`, ({ params }) => {
    const scenario = getCompanyScenario();

    if (params.company_id !== scenario.company.id) {
      return HttpResponse.json({ detail: 'Компания не найдена' }, { status: 404 });
    }

    const response = companyMembersGetListCompanyUserApiV1CompanyUserCompanyIdQueryResponseSchema.parse(
      scenario.company.members ?? [],
    );

    return HttpResponse.json(response);
  }),

  http.post(`${TEST_API_BASE_URL}/api/v1/company-user/:company_id/add-users/`, async ({ params, request }) => {
    const scenario = getCompanyScenario();

    if (params.company_id !== scenario.company.id) {
      return HttpResponse.json({ detail: 'Компания не найдена' }, { status: 404 });
    }

    const payload = companyMembersAddUsersToCompanyApiV1CompanyUserCompanyIdAddUsersMutationRequestSchema.parse(
      await request.json(),
    );

    const createdMember = addCompanyMemberToScenario({
      email: payload.email,
      role: payload.role ?? 'user',
      spec: payload.spec ?? '',
    });

    const response = companyMembersAddUsersToCompanyApiV1CompanyUserCompanyIdAddUsersMutationResponseSchema.parse([
      createdMember,
    ]);

    return HttpResponse.json(response);
  }),

  http.patch(`${TEST_API_BASE_URL}/api/v1/company-user/:company_id/:user_id/`, async ({ params, request }) => {
    const scenario = getCompanyScenario();

    if (params.company_id !== scenario.company.id) {
      return HttpResponse.json({ detail: 'Компания не найдена' }, { status: 404 });
    }

    const payload = companyMembersPatchCompanyUserApiV1CompanyUserCompanyIdUserIdMutationRequestSchema.parse(
      await request.json(),
    );

    const updatedMember = updateCompanyMemberInScenario({
      memberId: String(params.user_id),
      role: payload.role ?? 'user',
      spec: payload.spec ?? '',
    });

    const response = companyMembersPatchCompanyUserApiV1CompanyUserCompanyIdUserIdMutationResponseSchema.parse(
      updatedMember,
    );

    return HttpResponse.json(response);
  }),

  http.delete(`${TEST_API_BASE_URL}/api/v1/company-user/:company_id/:user_id/`, ({ params }) => {
    const scenario = getCompanyScenario();

    if (params.company_id !== scenario.company.id) {
      return HttpResponse.json({ detail: 'Компания не найдена' }, { status: 404 });
    }

    const deletedMember = deleteCompanyMemberFromScenario({
      memberId: String(params.user_id),
    });

    const response = companyMembersDeleteCompanyUserApiV1CompanyUserCompanyIdUserIdMutationResponseSchema.parse(
      deletedMember,
    );

    return HttpResponse.json(response);
  }),
];
