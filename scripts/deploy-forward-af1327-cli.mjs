#!/usr/bin/env node
// Separate fixed-incident CLI. No-args/help/parser failures never open runtime state.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { EXACT_FORWARD_AF1327, forwardAf1327Diagnostic } from './deploy-forward-af1327.mjs';
import { hasDeploySupervisor, DEPLOY_SUPERVISOR_PROGRAM } from './deploy-supervisor.mjs';

const ROOT = dirname(dirname(fileURLToPath(import.meta.url)));
export const FORWARD_AF1327_HELP =
  'Usage: node scripts/deploy-forward-af1327-cli.mjs check|continue --audit ' +
  EXACT_FORWARD_AF1327.audit +
  ' [--review <64hex> --ack-forward-only]\n' +
  'Fixed af1327 forward-only continuation. No args/help are inert; check is observational LIVE state/engine access, NOT an offline test. ' +
  'Continue requires a freshly reviewed token and the existing OS supervisor inode. No rebuild, gateway replacement, worker restart, migration or DB rollback. ' +
  'Any drift/uncertainty HOLD; no automatic retry, settlement repair or lock deletion.';

export function parseForwardAf1327(argv) {
  if (!Array.isArray(argv) || !argv.every((value) => typeof value === 'string')) {
    throw new Error('FORWARD_USAGE');
  }

  if (argv.length === 0 || (argv.length === 1 && ['--help', '-h'].includes(argv[0]))) {
    return { help: true };
  }

  const [command, ...args] = argv;

  if (!['check', 'continue'].includes(command)) {
    throw new Error('FORWARD_USAGE');
  }

  const value = { apply: command === 'continue' },
    seen = new Set();
  for (let index = 0; index < args.length; index++) {
    const flag = args[index];

    if (seen.has(flag)) {
      throw new Error('FORWARD_USAGE');
    }

    seen.add(flag);

    if (flag === '--audit' || flag === '--review') {
      const next = args[++index];

      if (!next || next.startsWith('--')) {
        throw new Error('FORWARD_USAGE');
      }

      value[flag.slice(2)] = next;
    } else if (flag === '--ack-forward-only') {
      value.ackForwardOnly = true;
    } else {
      throw new Error('FORWARD_USAGE');
    }
  }

  if (
    value.audit !== EXACT_FORWARD_AF1327.audit ||
    (value.apply
      ? !/^[a-f0-9]{64}$/.test(value.review ?? '') || value.ackForwardOnly !== true
      : seen.has('--review') || seen.has('--ack-forward-only'))
  ) {
    throw new Error('FORWARD_USAGE');
  }

  return value;
}

export async function forwardAf1327Main(
  argv = process.argv.slice(2),
  { root = ROOT, factory, log = console.log } = {},
) {
  let options;
  try {
    options = parseForwardAf1327(argv);
  } catch {
    log(JSON.stringify({ ok: false, code: 'FORWARD_AF1327_USAGE', lifecycle: false }));

    return 1;
  }

  if (options.help) {
    log(FORWARD_AF1327_HELP);

    return 0;
  }

  if (options.apply && !factory && !hasDeploySupervisor()) {
    // Recover takes the existing inode only. No ordinary-apply/new-lock fallback.
    const env = { ...process.env };
    delete env.DIP_DEPLOY_SUPERVISOR_FD;
    delete env.DIP_DEPLOY_SUPERVISOR_SESSION;

    return await new Promise((done) => {
      const child = spawn(
        '/usr/bin/python3',
        [
          '-I',
          '-c',
          DEPLOY_SUPERVISOR_PROGRAM,
          root,
          join(root, '.local-public-images'),
          process.execPath,
          fileURLToPath(import.meta.url),
          'recover',
          ...argv,
        ],
        { cwd: root, env, stdio: 'inherit' },
      );
      child.once('error', () => {
        log(JSON.stringify({ ok: false, code: 'FORWARD_SUPERVISOR_UNAVAILABLE', hold: true, retry: false }));
        done(1);
      });
      child.once('exit', (code, signal) => done(!signal && Number.isInteger(code) ? code : 1));
    });
  }

  try {
    const create = factory ?? (await import('./deploy-adapter.mjs')).createDeployAdapter;
    const result = await create({ root }).exactForwardAf1327(options);
    log(JSON.stringify({ ok: true, ...result }));

    return 0;
  } catch (error) {
    log(
      JSON.stringify({
        ok: false,
        ...(forwardAf1327Diagnostic(error) ?? { code: 'FORWARD_AF1327_REFUSED_OR_HOLD' }),
        audit: EXACT_FORWARD_AF1327.audit,
        hold: true,
        retry: false,
      }),
    );

    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = await forwardAf1327Main();
}
