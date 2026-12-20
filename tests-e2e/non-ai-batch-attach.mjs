// Attach ONLY to this explicitly identified test-runner PID. No auth/session values are read/output.
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createConnection } from 'node:net';
import { pathToFileURL } from 'node:url';
const [pidText, id] = process.argv.slice(2),
  pid = Number(pidText);
assert.ok(Number.isInteger(pid) && pid > 1 && /^[a-f0-9-]{36}$/.test(id));
const mainUrl = pathToFileURL(process.cwd() + '/tests-e2e/non-ai-batch-acceptance.mjs').href;
const nextUrl =
  pathToFileURL(process.cwd() + '/tests-e2e/non-ai-batch-continuation.mjs').href + '?readonly=2';
let ws,
  phase = 'signal';
const deadline = setTimeout(() => {
  ws?.close();
  process.exit(2);
}, 300000);
try {
  process.kill(pid, 'SIGUSR1');
  await new Promise((resolve) => setTimeout(resolve, 300));
  phase = 'inspector-metadata';
  const response = await fetch('http://127.0.0.1:9229/json/list', { signal: AbortSignal.timeout(2000) });
  const entries = await response.json();
  assert.equal(entries.length, 1);
  phase = 'websocket';
  ws = new WebSocket(entries[0].webSocketDebuggerUrl);
  await new Promise((resolve, reject) => {
    ws.onopen = resolve;
    ws.onerror = reject;
  });
  let sequence = 0;
  const pending = new Map();
  let paused;
  ws.onmessage = (event) => {
    const data = JSON.parse(event.data);

    if (data.id && pending.has(data.id)) {
      const wait = pending.get(data.id);
      pending.delete(data.id);
      data.error ? wait.reject(new Error('INSPECTOR_COMMAND')) : wait.resolve(data.result);
    } else if (data.method === 'Debugger.paused') {
      paused?.(data.params);
    }
  };
  const call = (method, params = {}) =>
    new Promise((resolve, reject) => {
      const id = ++sequence;
      pending.set(id, { resolve, reject });
      ws.send(JSON.stringify({ id, method, params }));
    });
  phase = 'own-pid';
  const identity = await call('Runtime.evaluate', { expression: 'process.pid', returnByValue: true });
  assert.equal(identity.result.value, pid); // Refuse an unrelated inspector before any other evaluation.
  phase = 'breakpoint';
  await call('Debugger.enable');
  const source = readFileSync(new URL('./non-ai-batch-acceptance.mjs', import.meta.url), 'utf8');
  const line = source
    .split('\n')
    .findIndex((value) => value.includes('if (!page || stopped || busyDiagnosis)'));
  assert.ok(line > 0);
  await call('Debugger.setBreakpointByUrl', { url: mainUrl, lineNumber: line });
  const stopped = new Promise((resolve) => {
    paused = resolve;
  });
  const socket = createConnection(`tests-e2e/test-results/j-${id}.sock`);
  socket.on('connect', () => socket.write('diagnose\n'));
  socket.on('data', () => {});
  socket.on('error', () => {});
  phase = 'pause';
  const frame = (await stopped).callFrames[0];
  phase = 'schedule';
  const expression = `globalThis.__ownedReadonlyAudit = import(${JSON.stringify(nextUrl)}).then(m => m.run({page, state, layout, ownStatus, readJson, active, getScanId: () => scanId, clearScanId: () => { scanId = undefined; }, getCreation: () => creation, getGate: () => gate, replaceGate: value => { gate = value; }})).catch(() => ({status:'CONTINUATION_FAILED'})); 'scheduled'`;
  const scheduled = await call('Debugger.evaluateOnCallFrame', {
    callFrameId: frame.callFrameId,
    expression,
    returnByValue: true,
  });
  assert.equal(scheduled.result.value, 'scheduled');
  await call('Debugger.resume');
  phase = 'readonly-result';
  const result = await call('Runtime.evaluate', {
    expression: 'globalThis.__ownedReadonlyAudit',
    awaitPromise: true,
    returnByValue: true,
  });

  if (result.exceptionDetails) {
    const description = result.exceptionDetails.exception?.description?.split('\n')[0] ?? '';
    console.log(
      JSON.stringify({
        failed: true,
        failureClass: result.exceptionDetails.exception?.className,
        diagnostic: /^(?:ReferenceError|TypeError|SyntaxError): [A-Za-z ._]+$/.test(description)
          ? description
          : 'UNCLASSIFIED',
      }),
    );
  } else {
    console.log(JSON.stringify(result.result.value, null, 2));
  }

  await call('Debugger.disable');
  await call('Runtime.evaluate', {
    expression:
      "setTimeout(() => { import('node:inspector').then(m => m.close()).catch(() => { globalThis.__ownedInspectorCloseFailure = 'INSPECTOR_CLOSE_FAILED'; }); }, 100); true",
    returnByValue: true,
  });
  socket.destroy();
  ws.close();
} catch {
  console.log(JSON.stringify({ status: 'BLOCKED', reason: 'OWN_RUNNER_ATTACH_FAILED', phase }));
  process.exitCode = 2;
} finally {
  clearTimeout(deadline);
  ws?.close();
}
