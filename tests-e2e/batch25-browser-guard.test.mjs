import test from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { permitted, ORIGIN, SCAN } from './batch25-browser-readonly.mjs';
test('read-only own scan fence blocks AI and every mutation', () => {
  for (const method of ['POST', 'PUT', 'PATCH', 'DELETE']) {
    for (const path of [
      '/api/v1/auth/register',
      '/api/v1/auth/login',
      `/api/v1/browser/scans/${SCAN}/llm/chat`,
      `/api/v1/browser/scans/${SCAN}/llm/summary`,
      '/api/v1/browser/scans',
    ]) {
      assert.equal(permitted(ORIGIN + path, method, 0), false);
    }
  }
  assert.equal(permitted(`${ORIGIN}/api/v1/browser/scans/${SCAN}/llm/history`, 'GET', 0), true);
  assert.equal(permitted(`${ORIGIN}/api/v1/browser/scans/other/llm/history`, 'GET', 0), false);
  assert.equal(permitted('http://127.0.0.1:8080/', 'GET', 0), false);
  assert.equal(permitted('https://api.openai.com/', 'GET', 0), false);
  assert.equal(permitted(`${ORIGIN}/account`, 'GET', 500), false);
});
test('runner has no screenshot, tracing, credentials reads or generation submission', async () => {
  const code = await readFile(new URL('./batch25-browser-readonly.mjs', import.meta.url), 'utf8');
  assert.doesNotMatch(code, /\.screenshot\(|\.tracing\.|private\.json|postData|\.request\.post|\.submit\(/);
  assert.match(code, /v\.autoSummary = false/);
  assert.match(code, /private-storage\.json.*\n.*chmod|chmod\(`\$\{dir\}\/private-storage\.json`,0o600\)/);
});
