import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);

  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

describe('TASK-122 shared api integration contracts (manual)', () => {
  it('keeps app bootstrap on shared api auth configuration and unified unauthorized invalidation', () => {
    const mainEntry = readSource('src/main.tsx');
    const sessionManager = readSource('src/app/session/app-session-manager.ts');
    const authSessionContract = readSource('src/app/providers/Router/auth-session-contract.ts');
    const userLoader = readSource('src/app/providers/Router/loader/userLoader.tsx');

    expect(mainEntry.source).toContain("import { configureApiAuth } from '@/shared/api/request-client';");
    expect(mainEntry.source).toContain('configureApiAuth({');
    expect(mainEntry.source).toContain('getAccessToken: () => useAuthStore.getState().getAccessToken()');
    expect(mainEntry.source).toContain("appSessionManager.invalidateSession({ reason: 'api_401' });");

    expect(sessionManager.source).toContain("import { queryClient } from '@/shared/api/query-client';");
    expect(sessionManager.source).toContain('clearQueryCache: () => queryClient.clear()');

    expect(authSessionContract.source).toContain(
      "import { parseApiError } from '@/shared/api/parse-api-error';",
    );
    expect(authSessionContract.source).toContain('return status === 401;');

    expect(userLoader.source).toContain("import { queryClient } from '@/shared/api/query-client';");
    expect(userLoader.source).toContain("appSessionManager.invalidateSession({ reason: 'api_401' });");
  });

  it('keeps manual API runtime boundaries on shared config facade and auth runtime ports', () => {
    const requestClient = readSource('src/shared/api/request-client.ts');
    const sharedApiConfig = readSource('src/shared/api/config.ts');
    const schemaCompat = readSource('src/shared/api/schema-compat.ts');

    expect(requestClient.source).toContain("from '@/shared/api/config';");
    expect(requestClient.source).toContain('configureAuthMiddlewarePort(input);');
    expect(requestClient.source).toContain('const baseURL = config.baseURL ?? API_CONFIG.API_BASE_URL;');
    expect(requestClient.source).toContain('export interface ConfigureAuthMiddlewarePortInput');
    expect(requestClient.source).toContain('const defaultAuthRuntimePort');
    expect(requestClient.source).toContain('await authRuntimePort.onUnauthorized(context);');

    expect(sharedApiConfig.source).toContain('VITE_API_BASE_URL');
    expect(sharedApiConfig.source).toContain('VITE_WS_BASE_URL');
    expect(schemaCompat.source).toContain("from './kubb/types';");
  });

  it('keeps generated request clients integrated through shared auth runtime ports', () => {
    const requestClient = readSource('src/shared/api/request-client.ts');
    const downloadMeetingShare = readSource('src/features/share/model/api/use-download-meeting-share.ts');
    const shareBoundary = readSource('src/features/share/model/share-boundary.ts');
    const shareApiAdapter = readSource('src/features/share/model/adapters/share-api.shared-adapter.ts');

    expect(requestClient.source).toContain('getAuthMiddlewareAccessToken');
    expect(requestClient.source).toContain('notifyAuthMiddlewareUnauthorized');
    expect(requestClient.source).toContain(
      "export const kubbPublicRequestClient = createKubbRequestClient('public');",
    );
    expect(requestClient.source).toContain(
      "export const kubbAuthRequestClient = createKubbRequestClient('auth');",
    );
    expect(requestClient.source).toContain("headers.set('Authorization', `Bearer ${accessToken}`);");

    expect(downloadMeetingShare.source).toContain("from '../share-boundary';");
    expect(downloadMeetingShare.source).toContain('readShareMeetingAccessToken');
    expect(downloadMeetingShare.source).toContain('Authorization: `Bearer ${token}`');

    expect(shareBoundary.source).toContain("from './adapters/share-api.shared-adapter';");
    expect(shareBoundary.source).toContain('export const readShareMeetingAccessToken');

    expect(shareApiAdapter.source).toContain("from '@/shared/api/request-client';");
    expect(shareApiAdapter.source).toContain('getAuthMiddlewareAccessToken');
  });

  it('keeps parseApiError integration as a shared error contract across auth/company/projects/meetings', () => {
    const parseFacade = readSource('src/shared/api/parse-api-error.ts');
    const queryClient = readSource('src/shared/api/query-client.ts');
    const loginHook = readSource('src/features/auth/model/api/login/use-login.ts');
    const companyUsersHook = readSource('src/features/company/model/api/use-list-company-users.ts');
    const projectsHook = readSource('src/features/projects/model/api/use-list-projects.ts');
    const deleteMeetingHook = readSource('src/features/meetings/core/model/api/use-delete-meeting.ts');

    expect(parseFacade.source).toContain('export const parseApiError =');
    expect(parseFacade.source).toContain('export const isApiErrorLike =');
    expect(parseFacade.source).toContain('const normalizeDetail =');

    expect(queryClient.source).toContain("import { parseApiError } from './parse-api-error';");
    expect(queryClient.source).toContain('if (status === 401) {');

    expect(loginHook.source).toContain("import { parseApiError } from '@/shared/api/parse-api-error';");
    expect(companyUsersHook.source).toContain(
      "import { parseApiError } from '@/shared/api/parse-api-error';",
    );
    expect(projectsHook.source).toContain("import { parseApiError } from '@/shared/api/parse-api-error';");
    expect(deleteMeetingHook.source).toContain(
      "import { parseApiError } from '@/shared/api/parse-api-error';",
    );
  });

  it('keeps websocket url and log sanitization contracts shared across notifications/ai-chat/meeting stacks', () => {
    const buildWsUrl = readSource('src/shared/api/ws/build-ws-url.ts');
    const sanitizeWsLog = readSource('src/shared/api/ws/sanitize-ws-log.ts');
    const resolveWsBaseUrl = readSource('src/shared/api/ws/resolve-ws-base-url.ts');
    const wsUtils = readSource('src/shared/api/ws/ws-utils.ts');
    const notificationsSocket = readSource(
      'src/features/notifications/model/notifications-websocket.service.ts',
    );
    const aiChatSocketRuntime = readSource('src/features/ai-chat/model/transport/use-ai-chat-socket-runtime.ts');
    const meetingChatSocket = readSource('src/features/meetings/comments/model/api/chat-websocket.service.ts');
    const meetingRecorderWsUrl = readSource('src/features/meetings/media/model/modules/meeting-recorder-ws-url.ts');

    expect(resolveWsBaseUrl.source).toContain("from '@/shared/api/config';");
    expect(resolveWsBaseUrl.source).toContain("from './ws-utils';");
    expect(buildWsUrl.source).toContain('export const buildWsUrl = ({');
    expect(buildWsUrl.source).toContain("accessTokenParamName = 'access_token'");
    expect(sanitizeWsLog.source).toContain("from './ws-utils';");
    expect(wsUtils.source).toContain('export const resolveWsBaseUrlCandidate =');
    expect(wsUtils.source).toContain('export const createWsSearchParams =');
    expect(wsUtils.source).toContain('export const sanitizeWsLogPayload =');
    expect(wsUtils.source).toContain('export const extractWsEventContext =');

    expect(notificationsSocket.source).toContain(
      "import { buildWsUrl } from '@/shared/api/ws/build-ws-url';",
    );
    expect(notificationsSocket.source).toContain('buildNotificationsWsUrl');

    expect(aiChatSocketRuntime.source).toContain("import { buildWsUrl } from '@/shared/api/ws/build-ws-url';");
    expect(aiChatSocketRuntime.source).toContain("from '@/shared/api/ws/sanitize-ws-log';");
    expect(aiChatSocketRuntime.source).toContain('return buildWsUrl({');
    expect(aiChatSocketRuntime.source).toContain("from '@/shared/api/ws/sanitize-ws-log';");

    expect(meetingChatSocket.source).toContain("import { buildWsUrl } from '@/shared/api/ws/build-ws-url';");
    expect(meetingChatSocket.source).toContain('return buildWsUrl({');

    expect(meetingRecorderWsUrl.source).toContain(
      "import { buildWsUrl } from '@/shared/api/ws/build-ws-url';",
    );
    expect(meetingRecorderWsUrl.source).toContain('return buildWsUrl({');
  });
});
