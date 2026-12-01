import fs from 'node:fs';
import path from 'node:path';

const meetingsPagePath = path.resolve(process.cwd(), 'src/pages/dashboard/meeting/list/MeetingsPage.tsx');

describe('TASK-064 meetings page client migration', () => {
  it('loads meetings via kubb request client and keeps meeting list endpoint', () => {
    const source = fs.readFileSync(meetingsPagePath, 'utf8');

    expect(source).toContain('kubbAuthRequestClient');
    expect(source).toContain("url: '/api/v1/meeting/'");
    expect(source).not.toContain('fetchClient.GET');
    expect(source).not.toContain("import { fetchClient } from '@/shared/api/request-client';");
  });
});
