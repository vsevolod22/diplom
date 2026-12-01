import fs from 'node:fs';
import path from 'node:path';

const authInitializerPath = path.resolve(process.cwd(), 'src/app/providers/Router/AuthInitializer.tsx');

describe('TASK-064 AuthInitializer refresh path', () => {
  it('uses kubb refresh endpoint with public request client instead of legacy instance client', () => {
    const source = fs.readFileSync(authInitializerPath, 'utf8');

    expect(source).toContain('postApiV1AuthTokenRefresh');
    expect(source).toContain("import { kubbPublicRequestClient } from '@/shared/api/request-client';");
    expect(source).toContain('client: kubbPublicRequestClient');
    expect(source).not.toContain('publicFetchClient');
  });
});
