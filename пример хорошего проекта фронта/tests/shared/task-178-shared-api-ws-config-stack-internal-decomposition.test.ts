import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../');
const wsRoot = path.resolve(repoRoot, 'src/shared/api/ws');
const requestClientPath = path.resolve(repoRoot, 'src/shared/api/request-client.ts');
const sharedApiConfigPath = path.resolve(repoRoot, 'src/shared/api/config.ts');

const buildWsUrlPath = path.resolve(wsRoot, 'build-ws-url.ts');
const resolveWsBaseUrlPath = path.resolve(wsRoot, 'resolve-ws-base-url.ts');
const sanitizeWsLogFacadePath = path.resolve(wsRoot, 'sanitize-ws-log.ts');
const wsUtilsPath = path.resolve(wsRoot, 'ws-utils.ts');

describe('TASK-178 shared API/WS config stack internal decomposition', () => {
  test('WS facades delegate URL normalization and base URL resolution into ws-utils', () => {
    const buildWsUrlSource = fs.readFileSync(buildWsUrlPath, 'utf8');
    const resolveWsBaseUrlSource = fs.readFileSync(resolveWsBaseUrlPath, 'utf8');

    expect(buildWsUrlSource).toContain("from './ws-utils';");
    expect(buildWsUrlSource).toContain('createWsSearchParams({');
    expect(buildWsUrlSource).toContain('const normalizedBase = normalizeWsBaseUrl(baseUrl);');
    expect(buildWsUrlSource).toContain('const normalizedPath = normalizeWsPath(path);');

    expect(resolveWsBaseUrlSource).toContain("from '@/shared/api/config';");
    expect(resolveWsBaseUrlSource).toContain("from './ws-utils';");
    expect(resolveWsBaseUrlSource).toContain('resolveWsBaseUrlCandidate({');
    expect(resolveWsBaseUrlSource).toContain('runtimeBaseUrl: API_CONFIG.WS_BASE_URL,');
  });

  test('WS sanitize facade delegates to reusable helpers from ws-utils', () => {
    const sanitizeFacadeSource = fs.readFileSync(sanitizeWsLogFacadePath, 'utf8');
    const wsUtilsSource = fs.readFileSync(wsUtilsPath, 'utf8');

    expect(sanitizeFacadeSource).toContain("from './ws-utils';");
    expect(sanitizeFacadeSource).not.toContain('WS_LOG_REDACTED_VALUE');

    expect(wsUtilsSource).toContain('export const WS_LOG_REDACTED_VALUE =');
    expect(wsUtilsSource).toContain('export const sanitizeWsUrl =');
    expect(wsUtilsSource).toContain('export const sanitizeWsLogString =');
    expect(wsUtilsSource).toContain('export const sanitizeWsLogPayload =');
    expect(wsUtilsSource).toContain('export const extractSocketTargetContext =');
    expect(wsUtilsSource).toContain('export const extractWsEventContext =');
  });

  test('manual API runtime boundary stays on shared/api config access', () => {
    const requestClientSource = fs.readFileSync(requestClientPath, 'utf8');
    const sharedApiConfigSource = fs.readFileSync(sharedApiConfigPath, 'utf8');

    expect(requestClientSource).toContain("from '@/shared/api/config';");
    expect(requestClientSource).toContain('const baseURL = config.baseURL ?? API_CONFIG.API_BASE_URL;');
    expect(requestClientSource).not.toContain("from '@/shared/config/api/config';");

    expect(sharedApiConfigSource).toContain('VITE_API_BASE_URL');
    expect(sharedApiConfigSource).toContain('VITE_WS_BASE_URL');
  });

  test('ws-utils exposes reusable helpers for WS URLs, fallbacks and log sanitization', () => {
    const wsUtilsSource = fs.readFileSync(wsUtilsPath, 'utf8');

    expect(wsUtilsSource).toContain('export const normalizeWsBaseUrl =');
    expect(wsUtilsSource).toContain('export const normalizeWsPath =');
    expect(wsUtilsSource).toContain('export const createWsSearchParams =');
    expect(wsUtilsSource).toContain('export const resolveWindowLocationWsBaseUrl =');
    expect(wsUtilsSource).toContain('export const resolveWsBaseUrlCandidate =');
  });
});
