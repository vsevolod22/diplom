import fs from 'node:fs';
import path from 'node:path';

const projectDetailsDataPath = path.resolve(
  process.cwd(),
  'src/pages/dashboard/project-details/model/useProjectDetailsData.ts',
);

describe('TASK-064 project details meetings client migration', () => {
  it('requests project meetings through kubb request client instead of fetchClient cast', () => {
    const source = fs.readFileSync(projectDetailsDataPath, 'utf8');

    expect(source).toContain('kubbAuthRequestClient');
    expect(source).toContain("url: `/api/v1/project/${projectId ?? ''}/meeting/`");
    expect(source).not.toContain('fetchClient as unknown as');
    expect(source).not.toContain("import { fetchClient } from '@/shared/api/request-client';");
  });
});
