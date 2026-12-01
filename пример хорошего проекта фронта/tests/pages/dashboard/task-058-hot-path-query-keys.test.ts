import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

describe('TASK-058 hot-path query key policy', () => {
  it('uses unified path-based key factories in meetings and project-details screens', () => {
    const meetingsPagePath = resolve(process.cwd(), 'src/pages/dashboard/meeting/list/MeetingsPage.tsx');
    const projectDetailsPath = resolve(
      process.cwd(),
      'src/pages/dashboard/project-details/model/useProjectDetailsData.ts',
    );

    const meetingsPageSource = readFileSync(meetingsPagePath, 'utf8');
    const projectDetailsSource = readFileSync(projectDetailsPath, 'utf8');

    expect(meetingsPageSource).toMatch(/meetingQueryKeys\.list\(/);
    expect(meetingsPageSource).not.toMatch(/queryKey:\s*\['meetings'/);

    expect(projectDetailsSource).toMatch(/projectQueryKeys\.meetingsPath\(/);
    expect(projectDetailsSource).not.toMatch(/queryKey:\s*\['project-meetings'/);
  });
});
