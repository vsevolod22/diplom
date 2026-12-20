import assert from 'node:assert/strict';
import { spawnSync } from 'node:child_process';
import * as fs from 'node:fs';
import { join } from 'node:path';
import { PUBLIC_AUTH_CURRENT_SCHEMA_PROBE } from './public-llm-stand.mjs';

// AuthStore in the worktree is A5. Keep older fixtures on their own explicit
// constructor instead of making their initial DB or mock version follow HEAD.
export const consentConstructor =
  /\n        CREATE TABLE IF NOT EXISTS account_chat_consent \([\s\S]*?\n        \);/;
function remove(path, ...patterns) {
  let source = fs.readFileSync(path, 'utf8');
  for (const pattern of patterns) {
    assert.match(source, pattern);
    source = source.replace(pattern, '');
  }
  fs.writeFileSync(path, source);
}

export function useLegacyAuthSources(root, version = 4) {
  assert.ok([3, 4].includes(version));
  const store = join(root, 'server/api/src/auth/auth.store.ts');
  const controller = join(root, 'server/api/src/auth/auth.controller.ts');
  remove(
    store,
    consentConstructor,
    /export type ChatConsent = [^\n]+\n/,
    /\n  getChatConsent\([\s\S]*?(?=\n  revoke\()/,
  );
  remove(
    controller,
    /,\s+type ChatConsent\b/,
    / \| 'chat-consent'/,
    /\n  @Get\('chat-consent'\)[\s\S]*?(?=\n  @Post\('change-password'\))/,
  );
  remove(
    join(root, 'server/deploy/public-stand.nginx.conf'),
    /        location = \/api\/v1\/auth\/chat-consent \{\n[\s\S]*?\n        }\n/,
  );
  fs.unlinkSync(join(root, 'src/shared/api/auth/chatConsent.ts'));

  if (version === 3) {
    remove(store, /\n        CREATE TABLE IF NOT EXISTS account_report_preferences \([\s\S]*?\n        \);/);
  }
}

export function runAuthSchemaProbe({ root, path, scratch, mode }) {
  const program = PUBLIC_AUTH_CURRENT_SCHEMA_PROBE.replace(
    "'/auth/auth.sqlite'",
    JSON.stringify(path),
  ).replace("'/tmp'", JSON.stringify(scratch));
  assert.notEqual(program, PUBLIC_AUTH_CURRENT_SCHEMA_PROBE);

  return spawnSync(process.execPath, ['--input-type=commonjs', '-e', program, mode], {
    cwd: join(root, 'server/api'),
    env: {},
    encoding: 'utf8',
    timeout: 5000,
    maxBuffer: 65536,
  });
}
