import fs from 'node:fs';
import path from 'node:path';

type SourceFile = {
  path: string;
  source: string;
};

const repoRoot = path.resolve(__dirname, '../../');
const sharedApiWsRoot = path.resolve(repoRoot, 'src/shared/api/ws');
const sharedApiConfigPath = path.resolve(repoRoot, 'src/shared/api/config.ts');

const readSource = (relativePath: string): SourceFile => {
  const absolutePath = path.resolve(repoRoot, relativePath);
  return {
    path: relativePath,
    source: fs.readFileSync(absolutePath, 'utf8'),
  };
};

const collectSourceFiles = (dirPath: string): string[] => {
  return fs.readdirSync(dirPath, { withFileTypes: true }).flatMap((entry) => {
    const targetPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      return collectSourceFiles(targetPath);
    }

    const isSourceFile = /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts');
    return entry.isFile() && isSourceFile ? [targetPath] : [];
  });
};

describe('TASK-179 shared API-WS config stack integration contracts', () => {
  it('keeps shared WS runtime facades delegated to ws-utils helpers and shared config facade', () => {
    const resolveWsBaseUrl = readSource('src/shared/api/ws/resolve-ws-base-url.ts');
    const buildWsUrl = readSource('src/shared/api/ws/build-ws-url.ts');
    const sanitizeWsLog = readSource('src/shared/api/ws/sanitize-ws-log.ts');
    const wsUtils = readSource('src/shared/api/ws/ws-utils.ts');

    expect(resolveWsBaseUrl.source).toContain("from '@/shared/api/config';");
    expect(resolveWsBaseUrl.source).toContain("from './ws-utils';");
    expect(resolveWsBaseUrl.source).toContain('return resolveWsBaseUrlCandidate({');
    expect(resolveWsBaseUrl.source).toContain('runtimeBaseUrl: API_CONFIG.WS_BASE_URL,');

    expect(buildWsUrl.source).toContain("from './ws-utils';");
    expect(buildWsUrl.source).toContain('const normalizedBase = normalizeWsBaseUrl(baseUrl);');
    expect(buildWsUrl.source).toContain('const normalizedPath = normalizeWsPath(path);');
    expect(buildWsUrl.source).toContain('const searchParams = createWsSearchParams({');

    expect(sanitizeWsLog.source).toContain("from './ws-utils';");
    expect(wsUtils.source).toContain('export const resolveWsBaseUrlCandidate =');
    expect(wsUtils.source).toContain('export const normalizeWsBaseUrl =');
    expect(wsUtils.source).toContain('export const createWsSearchParams =');
    expect(wsUtils.source).toContain('export const sanitizeWsLogPayload =');
    expect(wsUtils.source).toContain('export const extractWsEventContext =');
  });

  it('keeps websocket consumers on unified shared WS URL and sanitization contracts', () => {
    const notificationsSocket = readSource(
      'src/features/notifications/model/notifications-websocket.service.ts',
    );
    const aiChatSocketRuntime = readSource('src/features/ai-chat/model/transport/use-ai-chat-socket-runtime.ts');
    const meetingChatSocket = readSource('src/features/meetings/comments/model/api/chat-websocket.service.ts');
    const meetingRecorderWsUrl = readSource('src/features/meetings/media/model/modules/meeting-recorder-ws-url.ts');
    const websocketRecorder = readSource('src/features/meetings/media/model/hooks/use-web-socket-recorder.ts');

    expect(notificationsSocket.source).toContain("from '@/shared/api/ws/build-ws-url';");
    expect(notificationsSocket.source).toContain("from '@/shared/api/ws/resolve-ws-base-url';");
    expect(notificationsSocket.source).toContain('baseUrl: resolveWsBaseUrl(),');
    expect(notificationsSocket.source).toContain("const NOTIFICATIONS_WS_PATH = '/ws/notifications/';");

    expect(aiChatSocketRuntime.source).toContain("from '@/shared/api/ws/build-ws-url';");
    expect(aiChatSocketRuntime.source).toContain("from '@/shared/api/ws/resolve-ws-base-url';");
    expect(aiChatSocketRuntime.source).toContain("from '@/shared/api/ws/sanitize-ws-log';");
    expect(aiChatSocketRuntime.source).toContain('baseUrl: resolveAiChatWsBaseUrl(explicitBase),');
    expect(aiChatSocketRuntime.source).toContain('allowWindowLocationFallback: true,');
    expect(aiChatSocketRuntime.source).toContain("from '@/shared/api/ws/sanitize-ws-log';");

    expect(meetingChatSocket.source).toContain("from '@/shared/api/ws/build-ws-url';");
    expect(meetingChatSocket.source).toContain("from '@/shared/api/ws/resolve-ws-base-url';");
    expect(meetingChatSocket.source).toContain('baseUrl: resolveWsBaseUrl(),');
    expect(meetingChatSocket.source).toContain('path: `${CHAT_WS_PATH}/${encodedMeetingId}/chat/`,');

    expect(meetingRecorderWsUrl.source).toContain("from '@/shared/api/ws/build-ws-url';");
    expect(meetingRecorderWsUrl.source).toContain("from '@/shared/api/ws/resolve-ws-base-url';");
    expect(meetingRecorderWsUrl.source).toContain('baseUrl: resolveWsBaseUrl(),');
    expect(meetingRecorderWsUrl.source).toContain(
      'path: `${MEETING_RECORDER_WS_BASE_PATH}/${encodedMeetingId}/record/`,',
    );

    expect(websocketRecorder.source).toContain(
      "import { buildMeetingRecorderWsUrl } from '../modules/meeting-recorder-ws-url';",
    );
    expect(websocketRecorder.source).toContain('url = buildMeetingRecorderWsUrl(meetingId, accessToken);');
    expect(websocketRecorder.source).toContain('extractWsEventContext');
    expect(websocketRecorder.source).toContain('sanitizeWsLogPayload');
  });

  it('keeps manual API runtime boundaries on shared/api config and auth runtime ports', () => {
    const requestClientSource = readSource('src/shared/api/request-client.ts');
    const sharedApiConfigSource = readSource('src/shared/api/config.ts');

    expect(requestClientSource.source).toContain("from '@/shared/api/config';");
    expect(requestClientSource.source).toContain(
      'const baseURL = config.baseURL ?? API_CONFIG.API_BASE_URL;',
    );
    expect(requestClientSource.source).toContain('getAuthMiddlewareAccessToken');
    expect(requestClientSource.source).toContain('notifyAuthMiddlewareUnauthorized');
    expect(requestClientSource.source).toContain(
      "export const kubbPublicRequestClient = createKubbRequestClient('public');",
    );
    expect(requestClientSource.source).toContain(
      "export const kubbAuthRequestClient = createKubbRequestClient('auth');",
    );
    expect(requestClientSource.source).not.toContain("from '@/shared/config/api/config';");

    expect(sharedApiConfigSource.source).toContain('VITE_API_BASE_URL');
    expect(sharedApiConfigSource.source).toContain('VITE_WS_BASE_URL');
  });

  it('keeps shared/api/ws layer clean from cross-layer imports and config leaks', () => {
    const wsFiles = collectSourceFiles(sharedApiWsRoot);
    const forbiddenLayerImportPattern = /from ['"]@\/(app|pages|features|widgets|entities)\//;
    const configImportPattern = /from ['"]@\/shared\/config\/api\/config['"]/;

    const layerViolations = wsFiles
      .map((filePath) => ({
        filePath,
        source: fs.readFileSync(filePath, 'utf8'),
      }))
      .flatMap(({ filePath, source }) =>
        source
          .split('\n')
          .filter((line) => forbiddenLayerImportPattern.test(line))
          .map((line) => `${path.relative(repoRoot, filePath)} :: ${line.trim()}`),
      );

    const configImportViolations = wsFiles
      .filter((filePath) => configImportPattern.test(fs.readFileSync(filePath, 'utf8')))
      .map((filePath) => path.relative(repoRoot, filePath));

    expect(layerViolations).toEqual([]);
    expect(configImportViolations).toEqual([]);
  });
});
