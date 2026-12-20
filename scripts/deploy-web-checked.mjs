#!/usr/bin/env node
import { spawn } from 'node:child_process';
import { resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { DEPLOY_ERRORS } from './deploy-core.mjs';

const ROOT = fileURLToPath(new URL('../', import.meta.url));
const DEPLOY = 'scripts/deploy.mjs';
// Recursive host COPY sources in server/deploy/public-stand.Dockerfile, not the entire build context.
const WEB_COPY_DIRS = ['src/', 'public/'];
const FULL_HEAD = /^(?:[a-f0-9]{40}|[a-f0-9]{64})$/;
const HELP = `Usage: node scripts/deploy-web-checked.mjs [--apply --expect-head <full HEAD>]

Without flags: read-only status and web --plan; require ready and unlocked.
--apply --expect-head <full HEAD>: require a clean checkout at the exact lowercase Git HEAD
and no Git-ignored files under src/ or public/. Run fresh preflight and web --apply once,
then check receipt, checkout and status. expectedHead is a checkout guard, not build provenance.
--help, -h: show this help without running any checks.

Exit: 0 success, 1 Git/preflight refused, 2 lock busy, 3 apply failed or unconfirmed,
      4 apply completed but postflight qualification is unconfirmed, 64 invalid arguments.`;

function runCommand(command, args, options) {
  return new Promise((resolveResult) => {
    const child = spawn(command, args, { ...options, stdio: ['ignore', 'pipe', 'ignore'] });
    const chunks = [];
    let size = 0;
    let failed = false;
    child.on('error', () => {
      failed = true;
    });
    child.stdout.on('error', () => {
      failed = true;
    });
    child.stdout.on('data', (chunk) => {
      size += chunk.length;

      if (size <= 1024 ** 2) {
        chunks.push(chunk);
      } else {
        failed = true;
      }
    });
    // Drain excess output and await settlement; never kill an in-flight deploy.
    child.on('close', (code, signal) =>
      resolveResult({
        code: failed || signal ? null : code,
        stdout: failed || signal ? '' : Buffer.concat(chunks).toString('utf8'),
      }),
    );
  });
}

const record = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const onlyKeys = (value, keys) => Object.keys(value).every((key) => keys.includes(key));
const webOnly = (value) => Array.isArray(value) && value.length === 1 && value[0] === 'web';
const webScope = (value) =>
  webOnly(value.services) &&
  webOnly(value.interruptedServices) &&
  value.migration === false &&
  value.historyMigration === 'none';
const failure = (exitCode, phase, code, details = {}) => ({
  exitCode,
  result: { ok: false, phase, code, ...details },
});

async function invoke(run, command, args, options) {
  try {
    return await run(command, args, { cwd: ROOT, ...options });
  } catch {
    return null;
  }
}

function hasGitOutput(result) {
  return result?.code === 0 && typeof result.stdout === 'string';
}

function hasOnlyTrackedEntries(output) {
  return output
    .slice(0, -1)
    .split('\0')
    .every((entry) => entry.startsWith('H '));
}

async function checkGit(run, expectedHead) {
  // Do not let a caller's alternate index/worktree satisfy the checkout check.
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) => !key.startsWith('GIT_')));
  env.GIT_NO_LAZY_FETCH = '1';
  env.GIT_ALLOW_PROTOCOL = '';
  const git = (...args) =>
    invoke(run, 'git', ['--no-optional-locks', '--no-replace-objects', ...args], { env });
  const status = await git(
    '-c',
    'core.fsmonitor=false',
    '-c',
    'core.untrackedCache=false',
    'status',
    '--porcelain=v1',
    '-z',
    '--untracked-files=all',
    '--ignore-submodules=none',
  );

  if (!hasGitOutput(status)) {
    return 'GIT_CHECK_FAILED';
  }

  if (status.stdout !== '') {
    return 'GIT_DIRTY';
  }

  // Git status can hide tracked changes behind assume-unchanged or skip-worktree.
  const index = await git('ls-files', '-v', '-z');

  if (!hasGitOutput(index) || !index.stdout.endsWith('\0')) {
    return 'GIT_CHECK_FAILED';
  }

  if (!hasOnlyTrackedEntries(index.stdout)) {
    return 'GIT_INDEX_UNSAFE';
  }

  const ignored = await git(
    'ls-files',
    '--others',
    '--ignored',
    '--exclude-standard',
    '-z',
    '--',
    ...WEB_COPY_DIRS,
  );

  if (!hasGitOutput(ignored)) {
    return 'GIT_CHECK_FAILED';
  }

  if (ignored.stdout !== '') {
    return 'GIT_IGNORED_WEB_SOURCE';
  }

  const head = await git('rev-parse', '--show-prefix', '--verify', 'HEAD');

  // The empty prefix also proves the script's root is the checkout root.
  const hasRootHead =
    hasGitOutput(head) && /^\n[a-f0-9]+\n$/.test(head.stdout) && FULL_HEAD.test(head.stdout.slice(1, -1));

  if (!hasRootHead) {
    return 'GIT_CHECK_FAILED';
  }

  return head.stdout === `\n${expectedHead}\n` ? null : 'GIT_HEAD_MISMATCH';
}

async function deploy(run, mode, flag) {
  const child = await invoke(run, process.execPath, [DEPLOY, mode, ...(flag ? [flag] : [])]);
  let value;
  try {
    value = JSON.parse(child?.stdout);
  } catch {
    return {};
  }

  if (!record(value) || value.mode !== mode) {
    return {};
  }

  if (child.code === 0 && value.ok === true) {
    return { value };
  }

  if (
    value.ok !== false ||
    typeof value.code !== 'string' ||
    !Object.hasOwn(DEPLOY_ERRORS, value.code) ||
    child.code !== (value.code === 'DEPLOY_LOCKED' ? 2 : 1)
  ) {
    return {};
  }

  return { deployCode: value.code, value };
}

async function checkStatus(run) {
  const { value, deployCode } = await deploy(run, 'status');

  if (
    value?.ok !== true ||
    value.phase !== 'status' ||
    typeof value.ready !== 'boolean' ||
    typeof value.locked !== 'boolean' ||
    !onlyKeys(value, ['ok', 'mode', 'phase', 'ready', 'locked'])
  ) {
    return { code: 'STATUS_FAILED', status: null, ...(deployCode ? { deployCode } : {}) };
  }

  const status = { ready: value.ready, locked: value.locked };

  return { code: status.locked ? 'LOCK_BUSY' : status.ready ? null : 'NOT_READY', status };
}

function validPlanMetadata({ operations, historyVersion }) {
  const validOperations =
    operations === null ||
    (typeof operations === 'string' && /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,127}$/.test(operations));
  const validHistory =
    historyVersion === null || (Number.isSafeInteger(historyVersion) && historyVersion > 0);

  return validOperations && validHistory;
}

function checkedPlan(value) {
  if (
    value?.ok !== true ||
    value.phase !== 'plan' ||
    value.state !== 'unchanged' ||
    !webScope(value) ||
    value.upgradeOperations !== false ||
    value.historyMigrationConsent !== false ||
    value.verify !== false ||
    value.rollbackSafe !== true ||
    !validPlanMetadata(value) ||
    !onlyKeys(value, [
      'ok',
      'mode',
      'phase',
      'state',
      'services',
      'interruptedServices',
      'migration',
      'historyMigration',
      'historyMigrationConsent',
      'historyVersion',
      'upgradeOperations',
      'operations',
      'verify',
      'rollbackSafe',
      'nextAction',
    ])
  ) {
    return null;
  }

  const {
    services,
    interruptedServices,
    migration,
    historyMigration,
    upgradeOperations,
    operations,
    rollbackSafe,
  } = value;

  return {
    services,
    interruptedServices,
    migration,
    historyMigration,
    upgradeOperations,
    operations,
    rollbackSafe,
  };
}

function checkedReceipt(value, startedAt, finishedAt) {
  if (
    value?.ok !== true ||
    value.phase !== 'complete' ||
    value.state !== 'new-healthy' ||
    value.lock !== 'released' ||
    !onlyKeys(value, ['ok', 'mode', 'phase', 'state', 'lock', 'receipt'])
  ) {
    return null;
  }

  const { receipt } = value;

  if (
    !record(receipt) ||
    receipt.version !== 1 ||
    receipt.mode !== 'web' ||
    !webScope(receipt) ||
    receipt.healthy !== true ||
    receipt.verified !== false ||
    typeof receipt.completedAt !== 'string' ||
    !onlyKeys(receipt, [
      'version',
      'mode',
      'services',
      'interruptedServices',
      'migration',
      'historyMigration',
      'verified',
      'healthy',
      'completedAt',
    ])
  ) {
    return null;
  }

  const completedAt = Date.parse(receipt.completedAt);

  if (
    !Number.isFinite(completedAt) ||
    completedAt < startedAt ||
    completedAt > finishedAt ||
    new Date(completedAt).toISOString() !== receipt.completedAt
  ) {
    return null;
  }

  return receipt;
}

function applyFailure(deployCode, value) {
  const outcome = { apply: 'unconfirmed' };

  if (!deployCode) {
    return failure(3, 'apply', 'APPLY_UNCONFIRMED', outcome);
  }

  outcome.apply = 'failed';
  outcome.deployCode = deployCode;

  if (
    [
      'unchanged',
      'old-serving',
      'old-restored',
      'new-healthy',
      'recovery-required',
      'publication-uncertain',
    ].includes(value.state)
  ) {
    outcome.state = value.state;
  }

  if (['not-acquired', 'released', 'retained'].includes(value.lock)) {
    outcome.lock = value.lock;
  }

  if (typeof value.needsRecovery === 'boolean') {
    outcome.needsRecovery = value.needsRecovery;
  }

  return deployCode === 'DEPLOY_LOCKED'
    ? failure(2, 'apply', 'LOCK_BUSY', outcome)
    : failure(3, 'apply', 'APPLY_FAILED', outcome);
}

export async function runChecked(argv, { run = runCommand, now = Date.now } = {}) {
  if (argv.length === 1 && ['--help', '-h'].includes(argv[0])) {
    return { exitCode: 0, help: HELP };
  }

  const [applyFlag, headFlag, expectedHead] = argv;
  const apply =
    argv.length === 3 &&
    applyFlag === '--apply' &&
    headFlag === '--expect-head' &&
    FULL_HEAD.test(expectedHead);

  if (!apply && argv.length !== 0) {
    return failure(64, 'arguments', 'USAGE', { apply: 'not-attempted' });
  }

  if (apply) {
    const code = await checkGit(run, expectedHead);

    if (code) {
      return failure(1, 'git', code, { apply: 'not-attempted' });
    }
  }

  const { code, status, ...statusDetails } = await checkStatus(run);

  if (code) {
    return failure(code === 'LOCK_BUSY' ? 2 : 1, 'status', code, {
      apply: 'not-attempted',
      status,
      ...statusDetails,
    });
  }

  const proposed = await deploy(run, 'web', '--plan');
  const plan = checkedPlan(proposed.value);

  if (!plan) {
    const details = {
      apply: 'not-attempted',
      ...(proposed.deployCode ? { deployCode: proposed.deployCode } : {}),
    };

    return proposed.deployCode === 'DEPLOY_LOCKED'
      ? failure(2, 'plan', 'LOCK_BUSY', details)
      : failure(1, 'plan', proposed.deployCode ? 'PLAN_FAILED' : 'PLAN_UNCONFIRMED', details);
  }

  if (!apply) {
    return { exitCode: 0, result: { ok: true, phase: 'plan', apply: 'not-attempted', status, plan } };
  }

  const gitCode = await checkGit(run, expectedHead);

  if (gitCode) {
    return failure(1, 'git', gitCode, { apply: 'not-attempted' });
  }

  const startedAt = now();
  const applied = await deploy(run, 'web', '--apply');
  const receipt = checkedReceipt(applied.value, startedAt, now());

  if (!receipt) {
    return applyFailure(applied.deployCode, applied.value);
  }

  const checkoutCode = await checkGit(run, expectedHead);
  const { code: statusCode, ...postflight } = await checkStatus(run);
  const postflightCode = checkoutCode ?? statusCode;
  const complete = {
    apply: 'completed',
    expectedHead,
    state: 'new-healthy',
    lock: 'released',
    receipt,
    qualification: postflightCode ? 'unconfirmed' : 'confirmed',
    checkout: checkoutCode ? { ok: false, code: checkoutCode } : { ok: true },
    ...postflight,
    ...(statusCode ? { statusCode } : {}),
  };

  if (postflightCode) {
    return failure(4, 'postflight', postflightCode, complete);
  }

  return { exitCode: 0, result: { ok: true, phase: 'complete', ...complete } };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const { exitCode, result, help } = await runChecked(process.argv.slice(2));
  console.log(help ?? JSON.stringify(result));
  process.exitCode = exitCode;
}
