import { prepareSupportRequestMutationRequest } from '@/features/help-center/model/api/submit';
import type { SupportRequestMutationRequest } from '@/features/help-center/model/api/mutations';
import type { SupportRequestFormValues } from '@/features/help-center/model/form/support-request-form';
import type { HelpCenterCurrentUser } from '@/features/help-center/model/types/help-center';

const createSupportRequestValues = (): SupportRequestFormValues => ({
  tema: 'technical-issue',
  content: 'Cannot submit request',
  files: [],
});

const createCurrentUser = (): HelpCenterCurrentUser => ({
  spec: 'QA',
  workEmail: 'qa@example.com',
  companyId: 'company-1',
});

describe('help-center support request submit state', () => {
  it('prepares generated transport request from form values and current user snapshot', () => {
    const firstFile = new File(['hello'], 'request.txt', { type: 'text/plain' });
    const secondFile = new File(['world'], 'screenshot.png', { type: 'image/png' });
    const request = prepareSupportRequestMutationRequest({
      values: {
        ...createSupportRequestValues(),
        files: [firstFile, secondFile],
      },
      currentUser: createCurrentUser(),
      defaultPosition: 'Не указано',
    });

    expect(request).toEqual({
      ticket_id: null,
      tema: 'technical-issue',
      work_email: 'qa@example.com',
      company: 'company-1',
      position: 'QA',
      content: 'Cannot submit request',
      files: [firstFile, secondFile],
    });
  });

  it('falls back to translated default position when profile spec is empty', () => {
    const request: SupportRequestMutationRequest = prepareSupportRequestMutationRequest({
      values: createSupportRequestValues(),
      currentUser: {
        spec: '   ',
        workEmail: 'qa@example.com',
        companyId: 'company-1',
      },
      defaultPosition: 'Не указано',
    });

    expect(request.position).toBe('Не указано');
  });
});
