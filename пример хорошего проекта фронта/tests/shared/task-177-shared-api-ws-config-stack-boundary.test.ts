import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../');
const sharedApiWsRoot = path.resolve(repoRoot, 'src/shared/api/ws');
const wsConfigAdapterPath = path.resolve(
  sharedApiWsRoot,
  'adapters/ws-runtime-config.shared-config-adapter.ts',
);

const collectSourceFiles = (dirPath: string): string[] => {
  const entries = fs.readdirSync(dirPath, { withFileTypes: true });
  const files: string[] = [];

  for (const entry of entries) {
    const fullPath = path.resolve(dirPath, entry.name);

    if (entry.isDirectory()) {
      files.push(...collectSourceFiles(fullPath));
      continue;
    }

    if (entry.isFile() && /\.(ts|tsx)$/.test(entry.name) && !entry.name.endsWith('.d.ts')) {
      files.push(fullPath);
    }
  }

  return files;
};

const readSource = (relativePath: string): string => {
  return fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');
};

describe('TASK-177 shared API/WS config stack boundary contracts', () => {
  it('shared/api/ws keeps cross-layer imports out and isolates shared config bridge to adapter', () => {
    const files = collectSourceFiles(sharedApiWsRoot);
    const forbiddenLayerImportPattern = /from ['"]@\/(app|pages|features|widgets|entities)\//;

    const layerViolations = files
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

    expect(layerViolations).toEqual([]);

    const configImportPattern = /from ['"]@\/shared\/config\/api\/config['"]/;
    const configImportViolations = files
      .filter((filePath) => filePath !== wsConfigAdapterPath)
      .filter((filePath) => configImportPattern.test(fs.readFileSync(filePath, 'utf8')))
      .map((filePath) => path.relative(repoRoot, filePath));

    expect(configImportViolations).toEqual([]);
  });

  it('manual runtime boundaries keep config access through shared/api adapters', () => {
    const requestClientSource = readSource('src/shared/api/request-client.ts');
    const sharedApiConfigSource = readSource('src/shared/api/config.ts');
    const resolveWsBaseUrlSource = readSource('src/shared/api/ws/resolve-ws-base-url.ts');

    expect(requestClientSource).toContain("from '@/shared/api/config';");
    expect(requestClientSource).toContain('const baseURL = config.baseURL ?? API_CONFIG.API_BASE_URL;');
    expect(requestClientSource).toContain(
      "export const kubbPublicRequestClient = createKubbRequestClient('public');",
    );
    expect(requestClientSource).toContain(
      "export const kubbAuthRequestClient = createKubbRequestClient('auth');",
    );
    expect(requestClientSource).not.toContain("from '@/shared/config/api/config';");

    expect(sharedApiConfigSource).toContain('VITE_API_BASE_URL');
    expect(sharedApiConfigSource).toContain('VITE_WS_BASE_URL');
    expect(resolveWsBaseUrlSource).toContain("from '@/shared/api/config';");
    expect(resolveWsBaseUrlSource).toContain('runtimeBaseUrl: API_CONFIG.WS_BASE_URL,');
  });

  it('WS consumers resolve base URL through shared ws boundary without direct API_CONFIG import', () => {
    const notificationsSocket = readSource(
      'src/features/notifications/model/notifications-websocket.service.ts',
    );
    const aiChatSocketRuntime = readSource('src/features/ai-chat/model/transport/use-ai-chat-socket-runtime.ts');
    const meetingChatSocket = readSource('src/features/meetings/comments/model/api/chat-websocket.service.ts');
    const meetingRecorderWsUrl = readSource('src/features/meetings/media/model/modules/meeting-recorder-ws-url.ts');

    expect(notificationsSocket).toContain("from '@/shared/api/ws/resolve-ws-base-url';");
    expect(notificationsSocket).toContain('baseUrl: resolveWsBaseUrl(),');
    expect(notificationsSocket).not.toContain("from '@/shared/config/api/config';");

    expect(aiChatSocketRuntime).toContain("from '@/shared/api/ws/resolve-ws-base-url';");
    expect(aiChatSocketRuntime).toContain('const resolveAiChatWsBaseUrl =');
    expect(aiChatSocketRuntime).toContain('allowWindowLocationFallback: true,');
    expect(aiChatSocketRuntime).toContain('baseUrl: resolveAiChatWsBaseUrl(explicitBase),');
    expect(aiChatSocketRuntime).not.toContain("from '@/shared/config/api/config';");

    expect(meetingChatSocket).toContain("from '@/shared/api/ws/resolve-ws-base-url';");
    expect(meetingChatSocket).toContain('baseUrl: resolveWsBaseUrl(),');
    expect(meetingChatSocket).not.toContain("from '@/shared/config/api/config';");

    expect(meetingRecorderWsUrl).toContain("from '@/shared/api/ws/resolve-ws-base-url';");
    expect(meetingRecorderWsUrl).toContain('baseUrl: resolveWsBaseUrl(),');
    expect(meetingRecorderWsUrl).not.toContain("from '@/shared/config/api/config';");
  });
});
