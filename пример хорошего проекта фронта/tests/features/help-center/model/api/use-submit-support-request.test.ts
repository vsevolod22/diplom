import fs from 'node:fs';
import path from 'node:path';

const repoRoot = path.resolve(__dirname, '../../../../..');

const readSource = (relativePath: string): string =>
  fs.readFileSync(path.resolve(repoRoot, relativePath), 'utf8');

describe('TASK-247 help-center support mutation boundary', () => {
  it('keeps mutation layer as a thin wrapper around generated kubb ticket mutation', () => {
    const source = readSource('src/features/help-center/model/mutations.ts');

    expect(source).toContain("import { usePostApiV1Ticket } from '@/shared/api/kubb';");
    expect(source).toContain("import { kubbAuthHookClientOptions } from '@/shared/api/kubb-client-config';");
    expect(source).toContain('export type SupportRequestMutationRequest = PostApiV1TicketMutationRequest;');
    expect(source).toContain('export const useSupportRequestMutation = () => usePostApiV1Ticket(kubbAuthHookClientOptions);');
    expect(source).not.toContain('supportRequestMutationOptions');
  });

  it('does not recreate transport mapping or inline FormData handling in the mutation layer', () => {
    const source = readSource('src/features/help-center/model/mutations.ts');

    expect(source).not.toContain('new FormData');
    expect(source).not.toContain('work_email:');
    expect(source).not.toContain('company:');
    expect(source).not.toContain('files: values.file');
    expect(source).not.toContain(' as ');
  });
});
