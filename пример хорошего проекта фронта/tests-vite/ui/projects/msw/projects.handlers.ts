import { http, HttpResponse } from 'msw';

import {
  projectsCreateProjectApiV1ProjectMutationRequestSchema,
  projectsCreateProjectApiV1ProjectMutationResponseSchema,
  projectsDeleteProjectApiV1ProjectProjectIdMutationResponseSchema,
  projectsGetListProjectsApiV1ProjectQueryResponseSchema,
} from '../../../../src/shared/api/kubb';
import { addProjectToScenario, deleteProjectFromScenario, getProjectsScenario } from './projects.scenario';

const TEST_API_BASE_URL = 'http://localhost';

export const projectsHandlers = [
  http.get(`${TEST_API_BASE_URL}/api/v1/project/`, ({ request }) => {
    const url = new URL(request.url);
    const query = url.searchParams.get('q')?.trim().toLowerCase() ?? '';
    const status = url.searchParams.get('status')?.trim().toLowerCase() ?? '';

    const filteredProjects = getProjectsScenario().filter((project) => {
      const matchesQuery =
        query.length === 0 ||
        (project.title ?? '').toLowerCase().includes(query) ||
        (project.desc ?? '').toLowerCase().includes(query);
      const matchesStatus = status.length === 0 || (project.status ?? '').toLowerCase() === status;

      return matchesQuery && matchesStatus;
    });

    const response = projectsGetListProjectsApiV1ProjectQueryResponseSchema.parse(filteredProjects);

    return HttpResponse.json(response);
  }),

  http.post(`${TEST_API_BASE_URL}/api/v1/project/`, async ({ request }) => {
    const payload = projectsCreateProjectApiV1ProjectMutationRequestSchema.parse(await request.json());
    const createdProject = addProjectToScenario(payload);
    const response = projectsCreateProjectApiV1ProjectMutationResponseSchema.parse(createdProject);

    return HttpResponse.json(response);
  }),

  http.delete(`${TEST_API_BASE_URL}/api/v1/project/:project_id/`, ({ params }) => {
    const deletedProject = deleteProjectFromScenario(String(params.project_id));

    if (!deletedProject) {
      return HttpResponse.json({ detail: 'Проект не найден' }, { status: 404 });
    }

    const response = projectsDeleteProjectApiV1ProjectProjectIdMutationResponseSchema.parse(deletedProject);

    return HttpResponse.json(response);
  }),

  http.get(`${TEST_API_BASE_URL}/api/v1/cred/amo_crm/exists/`, () => HttpResponse.json(false)),
  http.get(`${TEST_API_BASE_URL}/api/v1/cred/atlassian/exists/`, () => HttpResponse.json(false)),
  http.get(`${TEST_API_BASE_URL}/api/v1/cred/bitrix24/exists/`, () => HttpResponse.json(false)),
  http.get(`${TEST_API_BASE_URL}/api/v1/cred/trello/exists/`, () => HttpResponse.json(false)),
  http.get(`${TEST_API_BASE_URL}/api/v1/cred/yandex/exists/`, () => HttpResponse.json(false)),
];
