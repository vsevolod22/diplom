import fs from 'node:fs';
import path from 'node:path';

const LEGACY_RQ_CLIENT_PATH = path.resolve(process.cwd(), 'src/shared/api/legacy/rq-client.ts');
const LEGACY_SCHEMA_INDEX_PATH = path.resolve(process.cwd(), 'src/shared/api/schema/index.ts');
const LEGACY_SCHEMA_GENERATED_PATH = path.resolve(process.cwd(), 'src/shared/api/schema/generated.ts');

describe('TASK-067 legacy API artifacts cleanup', () => {
  it('removes legacy compatibility and schema export artifacts from src/shared/api', () => {
    expect(fs.existsSync(LEGACY_RQ_CLIENT_PATH)).toBe(false);
    expect(fs.existsSync(LEGACY_SCHEMA_INDEX_PATH)).toBe(false);
    expect(fs.existsSync(LEGACY_SCHEMA_GENERATED_PATH)).toBe(false);
  });
});
