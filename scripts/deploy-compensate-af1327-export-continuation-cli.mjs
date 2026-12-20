#!/usr/bin/env node
// Exact failed-compensation export continuation. Help/usage are inert; check is LIVE readonly.
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { spawn } from 'node:child_process';
import { EXACT_FORWARD_AF1327 as INCIDENT } from './deploy-forward-af1327.mjs';
import {
  prepareAf1327ExportContinuation,
  exportContinuationDiagnostic,
} from './deploy-compensate-af1327-export-continuation.mjs';
import { hasDeploySupervisor, DEPLOY_SUPERVISOR_PROGRAM } from './deploy-supervisor.mjs';

const ENTRY = fileURLToPath(import.meta.url),
  ROOT = dirname(dirname(ENTRY));
export const EXPORT_CONTINUATION_AF1327_HELP =
  'Usage: node scripts/deploy-compensate-af1327-export-continuation-cli.mjs check|continue --audit ' +
  INCIDENT.audit +
  ' --ack-current-filesystem-authority --ack-current-runtime-authority [--review <64hex> --ack-expired-export]\n' +
  'ONLY the retained failed AF1327 compensation with pending1116 readonly export and exact exited73 helper. ' +
  'No args/help are inert; check reads LIVE Docker/state, including the retained helper, and performs fixed internal core probes. ' +
  'Check and continue require explicit NEW-CURRENT-FILESYSTEM and NEW-CURRENT-RUNTIME acknowledgments; historical filesystem/runtime continuity is UNVERIFIED, never normalized. ' +
  'Runtime authority v2 adopts only the exact already-running worker/egress/llm-egress/openai-egress process plus typed SandboxID/Key and known endpoint IDs/MACs (scan_internal IP only for worker/egress); NetworkIDs/IPAM/membership/ports/privileges remain strict and current bindings are pinned. No worker/gateway restart or caller role/epoch/network overrides. ' +
  'With that same runtime ack, only historical HostConfig.Dns/DnsOptions/DnsSearch null versus empty-array pairs on the eight fixed roles are representation-equivalent; transitions are recorded, raw current controls and all stopped-role epochs remain strict. ' +
  'Current volume UUID comes only from bounded df -P mount discovery plus diskutil of that exact mount; no volume/root/dev overrides. Continue needs a separately reviewed fresh token and current inherited supervisor inode. ' +
  'Preserve every old partial/journal; fresh helper SQLite backups, unchanged300s keeper/280s budget; full physical four-store size+SHA256 identity, zero chunks, full pre/post guards. ' +
  'Retire ONLY the exact exited73 helper after accepted fresh four-store equality; never start/restart/stop it. ' +
  'OLD API once, equality, OLD web last; CVE-expired/degraded, not NEW publication or global read-only. ' +
  'No scan/provider/refresh/build/pull/migration/DB rollback, automatic retry or owner deletion. Any uncertainty HOLD.';

export function parseExportContinuationAf1327(argv) {
  if (!Array.isArray(argv) || !argv.every((value) => typeof value === 'string')) {
    throw Error('EXPORT_CONTINUATION_USAGE');
  }

  if (argv.length === 0 || (argv.length === 1 && ['--help', '-h'].includes(argv[0]))) {
    return { help: true };
  }

  const [command, ...args] = argv;

  if (!['check', 'continue'].includes(command)) {
    throw Error('EXPORT_CONTINUATION_USAGE');
  }

  const result = { apply: command === 'continue' },
    seen = new Set();
  for (let i = 0; i < args.length; i++) {
    const flag = args[i];

    if (seen.has(flag)) {
      throw Error('EXPORT_CONTINUATION_USAGE');
    }

    seen.add(flag);

    if (['--audit', '--review'].includes(flag)) {
      const value = args[++i];

      if (!value || value.startsWith('--')) {
        throw Error('EXPORT_CONTINUATION_USAGE');
      }

      result[flag.slice(2)] = value;
    } else if (flag === '--ack-expired-export') {
      result.ackExpiredExport = true;
    } else if (flag === '--ack-current-filesystem-authority') {
      result.ackCurrentFilesystemAuthority = true;
    } else if (flag === '--ack-current-runtime-authority') {
      result.ackCurrentRuntimeAuthority = true;
    } else {
      throw Error('EXPORT_CONTINUATION_USAGE');
    }
  }

  if (
    result.audit !== INCIDENT.audit ||
    result.ackCurrentFilesystemAuthority !== true ||
    result.ackCurrentRuntimeAuthority !== true ||
    (result.apply
      ? !/^[a-f0-9]{64}$/.test(result.review ?? '') || result.ackExpiredExport !== true
      : seen.has('--review') || seen.has('--ack-expired-export'))
  ) {
    throw Error('EXPORT_CONTINUATION_USAGE');
  }

  return result;
}

export async function superviseExportContinuationAf1327(
  root,
  argv,
  { spawnChild = spawn, log = console.log } = {},
) {
  const env = { ...process.env };
  delete env.DIP_DEPLOY_SUPERVISOR_FD;
  delete env.DIP_DEPLOY_SUPERVISOR_SESSION;

  return await new Promise((done) => {
    const child = spawnChild(
      '/usr/bin/python3',
      [
        '-I',
        '-c',
        DEPLOY_SUPERVISOR_PROGRAM,
        root,
        join(root, '.local-public-images'),
        process.execPath,
        ENTRY,
        'recover',
        ...argv,
      ],
      { cwd: root, env, stdio: 'inherit' },
    );
    child.once('error', () => {
      log(
        JSON.stringify({
          ok: false,
          code: 'EXPORT_CONTINUATION_SUPERVISOR_UNAVAILABLE',
          hold: true,
          retry: false,
        }),
      );
      done(1);
    });
    child.once('exit', (code, signal) => done(!signal && Number.isInteger(code) ? code : 1));
  });
}

export async function exportContinuationAf1327Main(
  argv = process.argv.slice(2),
  {
    root = ROOT,
    prepare = prepareAf1327ExportContinuation,
    hasSupervisor = hasDeploySupervisor,
    supervise = superviseExportContinuationAf1327,
    log = console.log,
  } = {},
) {
  let options;
  try {
    options = parseExportContinuationAf1327(argv);
  } catch {
    log(JSON.stringify({ ok: false, code: 'EXPORT_CONTINUATION_USAGE', lifecycle: false }));

    return 1;
  }

  if (options.help) {
    log(EXPORT_CONTINUATION_AF1327_HELP);

    return 0;
  }

  if (options.apply && !hasSupervisor()) {
    return await supervise(root, argv, { log });
  }

  try {
    const { audit, ...argumentsOnly } = options;
    const plan = await prepare({ root, ...argumentsOnly });
    log(JSON.stringify({ ok: true, ...(options.apply ? await plan.execute() : plan.summary) }));

    return 0;
  } catch (error) {
    log(
      JSON.stringify({
        ok: false,
        ...exportContinuationDiagnostic(error),
        audit: INCIDENT.audit,
        hold: true,
        retry: false,
        nextAction:
          'Preserve all original/failed-compensation/continuation evidence and guards. Do not retry, restart or manually clean up helpers.',
      }),
    );

    return 1;
  }
}

if (process.argv[1] && resolve(process.argv[1]) === ENTRY) {
  process.exitCode = await exportContinuationAf1327Main();
}
