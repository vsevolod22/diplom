// TEST ONLY. Import/default/emit are inert. Native execution requires independent review.
// No transport clone: observe only the existing HTTPS response callback in this process.
import https from 'node:https';
import { syncBuiltinESMExports } from 'node:module';
import { createHash } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { open, realpath } from 'node:fs/promises';
import { dirname, join } from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

export const ERROR_BYTES = 8192;
export const DRAIN_MS = 2000;
export const DEADLINE_MS = 90_000;
const UUID = /^[a-f0-9]{8}-[a-f0-9]{4}-4[a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/;
const hash = (value) => createHash('sha256').update(value).digest('hex');
const fail = () => {
  throw new Error('DIAGNOSTIC_REFUSED');
};
const object = (value) => value !== null && typeof value === 'object' && !Array.isArray(value);
const PARAMS = new Set([
  'response_format',
  'response_format.type',
  'response_format.json_schema',
  'response_format.json_schema.name',
  'response_format.json_schema.strict',
  'response_format.json_schema.schema',
  'response_format.json_schema.schema.required',
  'response_format.json_schema.schema.additionalProperties',
  'response_format.json_schema.schema.properties.text',
  'response_format.json_schema.schema.properties.citations',
  'response_format.json_schema.schema.properties.citations.items',
  'reasoning',
  'reasoning.enabled',
  'reasoning.exclude',
  'max_tokens',
  'temperature',
  'stream',
  'model',
  'messages',
  'provider',
  'provider.require_parameters',
  'provider.data_collection',
  'provider.only',
  'provider.max_price',
]);
const READS = new Set(['complete', 'limit', 'timeout', 'aborted', 'io_error']);

// Untrusted messages remain local variables only. Unknown strings never enter output.
export function classifyErrorBody(bytes, status, read = 'complete') {
  const out = {
    status: Number.isInteger(status) && status >= 300 && status <= 599 ? status : 0,
    read: bytes.length > ERROR_BYTES ? 'limit' : READS.has(read) ? read : 'io_error',
    bytes: Math.min(bytes.length, ERROR_BYTES),
    category: 'unknown',
    param: 'unknown',
    paramPresent: false,
    jsonValid: false,
    nestedJson: false,
  };

  if (read !== 'complete' || bytes.length > ERROR_BYTES) {
    return out;
  }

  try {
    let root = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
    out.jsonValid = true;
    const messages = [];
    for (let depth = 0; depth < 3 && object(root); depth++) {
      const error = object(root.error) ? root.error : root;

      if (typeof error.param === 'string') {
        out.paramPresent = true;

        if (PARAMS.has(error.param)) {
          out.param = error.param;
        }
      }

      if (typeof error.message === 'string' && Buffer.byteLength(error.message) <= ERROR_BYTES) {
        messages.push(error.message);
      }

      const raw = object(error.metadata) ? error.metadata.raw : undefined;

      if (typeof raw !== 'string' || Buffer.byteLength(raw) > ERROR_BYTES) {
        break;
      }

      try {
        root = JSON.parse(raw);
        out.nestedJson = true;
      } catch {
        break;
      }
    }
    const text = messages.join('\n');

    if (
      /invalid\s+(?:json\s+)?schema|schema.*(?:invalid|required|additionalProperties|items|unsupported)/iu.test(
        text,
      )
    ) {
      out.category = 'schema_invalid';
    } else if (
      /unsupported\s+(?:parameter|param)|parameter.*not\s+supported|unrecognized.*parameter/iu.test(text)
    ) {
      out.category = 'unsupported_parameter';
    } else if (/no\s+(?:eligible\s+)?(?:endpoints?|providers?)|no.*provider.*available/iu.test(text)) {
      out.category = 'no_eligible_endpoint';
    } else if (/data.collection|privacy|training|retention|zero.data.retention/iu.test(text)) {
      out.category = 'privacy_policy';
    } else if (/context.length|max.tokens|token.limit/iu.test(text)) {
      out.category = 'token_limit';
    } else if (status === 401) {
      out.category = 'authentication';
    } else if (status === 429 || status === 503) {
      out.category = 'rate_limit';
    }
  } catch {
    /* Finite invalid JSON result, no parser message. */
  }

  return out;
}

// Original callback sees the same IncomingMessage/status/headers after a finite error drain.
// Successful responses are passed through synchronously, without consuming a byte.
export function observeResponse(
  message,
  callback,
  record,
  { signal, setTimer = setTimeout, clearTimer = clearTimeout } = {},
) {
  const status = message.statusCode;

  if (!Number.isInteger(status) || status < 300 || status > 599) {
    callback(message);

    return;
  }

  let chunks = [],
    bytes = 0,
    done = false,
    timer;
  const finish = (read) => {
    if (done) {
      return;
    }

    done = true;
    clearTimer(timer);
    for (const [name, handler] of [
      ['data', data],
      ['end', end],
      ['error', error],
      ['aborted', abort],
    ]) {
      message.removeListener(name, handler);
    }
    signal?.removeEventListener('abort', abort);
    message.pause();
    const buffer = Buffer.concat(chunks);
    try {
      record(classifyErrorBody(buffer, status, read));
    } finally {
      buffer.fill(0);
      for (const chunk of chunks) {
        chunk.fill(0);
      }
      chunks = [];
      callback(message);
    }
  };
  const data = (chunk) => {
    const value = Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk);

    if (bytes + value.length > ERROR_BYTES) {
      finish('limit');

      return;
    }

    bytes += value.length;
    chunks.push(Buffer.from(value));
  };
  const end = () => finish('complete');
  const error = () => finish('io_error');
  const abort = () => finish('aborted');
  timer = setTimer(() => finish('timeout'), DRAIN_MS);
  message.on('data', data);
  message.once('end', end);
  message.once('error', error);
  message.once('aborted', abort);
  signal?.addEventListener('abort', abort, { once: true });

  if (signal?.aborted) {
    abort();
  }
}

export function installHttpsObserver(record, signal, module = https, sync = syncBuiltinESMExports) {
  const original = module.request;
  let requests = 0,
    responseStatus = 0;
  function intercepted(options, callback) {
    if (
      requests !== 0 ||
      !object(options) ||
      options.hostname !== 'openrouter.ai' ||
      options.path !== '/api/v1/chat/completions' ||
      options.method !== 'POST' ||
      options.port !== undefined ||
      !options.agent ||
      typeof options.agent.createConnection !== 'function' ||
      typeof callback !== 'function'
    ) {
      return fail();
    }

    requests++;

    // Options, TLS agent, headers and body are not inspected, copied or replaced.
    return Reflect.apply(original, module, [
      options,
      (message) => {
        responseStatus =
          Number.isInteger(message.statusCode) && message.statusCode >= 100 && message.statusCode <= 599
            ? message.statusCode
            : 0;
        observeResponse(message, callback, record, { signal });
      },
    ]);
  }

  module.request = intercepted;
  sync();

  return {
    requests: () => requests,
    status: () => responseStatus,
    restore() {
      if (module.request !== intercepted) {
        return fail();
      }

      module.request = original;
      sync();
    },
  };
}

export function syntheticInput() {
  const finding = {
    check: 'vuln',
    findingId: `vuln-${'a'.repeat(64)}`,
    severity: 'HIGH',
    cveId: 'CVE-2026-1234',
    identifierKind: 'cve',
    ecosystem: 'deb',
    provenanceRef: `target-${'d'.repeat(64)}`,
    packageName: 'fixture-package',
    installedVersion: '1.0',
    fixedVersion: null,
    fixedVersionReported: false,
    advisoryState: 'unknown',
  };
  const unknown = { outcome: 'unknown', reason: 'CHECK_NOT_REQUESTED' };

  return {
    report: {
      scanId: '00000000-0000-4000-8000-000000000064',
      digest: `sha256:${'b'.repeat(64)}`,
      platform: 'linux/amd64',
      reportVersion: 'c'.repeat(64),
      profile: 'public-hub-amd64-v1',
      state: 'completed',
      attempt: 1,
      requestedChecks: ['vuln'],
      findingCount: 1,
      findings: [finding],
      identifierCounts: { cve: 1, debianTemp: 0 },
      findingCounts: {
        byCheck: { secret: null, sbom: null, vuln: 1, config: null },
        bySeverity: { UNKNOWN: 0, LOW: 0, MEDIUM: 0, HIGH: 1, CRITICAL: 0 },
      },
      coverage: {
        secret: unknown,
        sbom: unknown,
        config: unknown,
        vuln: { outcome: 'checked', scope: 'image', findingCount: 1 },
      },
      checkedIsNotSafe: true,
      omittedEvidence:
        'All free text, URLs, credentials, env and raw output excluded; package identities and versions are sanitized scanner facts',
    },
    head: {
      epoch: '00000000-0000-4000-8000-000000000065',
      revision: 0,
      turns: [],
      decisions: [],
      pending: null,
    },
    question: 'Кратко назови одно ограничение покрытия отчёта.',
  };
}

// Collaborators are production objects at native execution, injected pure fixtures in offline tests.
export async function executeProbe({
  attemptId,
  provider,
  prepared,
  policy,
  report,
  ledger,
  validate,
  diagnostic,
  phases,
  reasons,
  signal,
  inspectSynthetic,
}) {
  if (!UUID.test(attemptId) || signal.aborted) {
    return fail();
  }

  const result = {
    attemptId,
    scope: 'synthetic-chat-provider-diagnostic',
    maxPosts: 1,
    posts: 0,
    status: 'BLOCKED',
    accounting: 'not-reserved',
    schemaValid: false,
    cited: false,
    russian: false,
    semanticAccuracy: 'unverified',
    rawArtifacts: false,
    credentialsPersisted: false,
  };
  let reservation,
    dispatched = false,
    guardUsed = false;
  try {
    reservation = ledger.reserve(
      {
        subject: `diagnostic-chat:${attemptId}`,
        scanId: report.scanId,
        reportVersion: report.reportVersion,
        policyVersion: policy.version,
        requestHash: prepared.hash,
      },
      prepared.reserve,
    );
    result.accounting = 'reserved';
    const raw = await provider.generateGuarded(
      prepared,
      policy,
      signal,
      {
        policy: ledger.policy,
        observe(observation) {
          if (!ledger.observe(reservation, observation)) {
            return fail();
          }

          result.accounting = 'settled-provider-reported-not-invoice';
        },
      },
      (send) => {
        if (guardUsed || signal.aborted) {
          return fail();
        }

        guardUsed = true;

        if (!ledger.dispatch(reservation)) {
          return fail();
        }

        dispatched = true;
        result.posts = 1;
        result.accounting = 'dispatched-held-consumption-unknown';
        send();
      },
    );

    if (!dispatched || result.accounting !== 'settled-provider-reported-not-invoice') {
      return fail();
    }

    const reply = validate(raw, report, false);
    result.schemaValid = true;
    result.cited = reply.sources.length > 0;

    if (inspectSynthetic) {
      result.residual = inspectSynthetic(reply, report);
    }

    validate(raw, report, true);
    result.russian = true;
    result.status = 'PASS';
  } catch (error) {
    result.status = 'FAIL';
    const detail = diagnostic(error);

    if (detail && phases.includes(detail.phase) && reasons.includes(detail.reason)) {
      result.diagnostic = { phase: detail.phase, reason: detail.reason };
    }
  } finally {
    // Never release a dispatched liability, including provider400 or rejected content.
    if (reservation && !dispatched) {
      result.accounting = ledger.release(reservation)
        ? 'released-before-dispatch'
        : 'reserved-release-unconfirmed';
    }
  }

  return result;
}

// Finite vocabulary prevents even short arbitrary secrets from becoming output tokens.
const RESIDUAL_WORDS = new Set(
  'the a an is are was were be been being this that these those it its of for to from in on with without and or not no only unknown coverage scan report package version vulnerability vulnerabilities finding findings check checks image container evidence available unavailable confirmed unconfirmed partial incomplete complete security safe risk risks cannot determine guarantee limited limitation limitations metadata dependency dependencies information insufficient fixture-package'.split(
    ' ',
  ),
);
export function syntheticResidual(
  reply,
  report,
  { withoutCitedPackageIdentifiers, withoutPreservedIdentifiers, publicReportHumanText },
) {
  if (JSON.stringify(report) !== JSON.stringify(syntheticInput().report)) {
    return fail();
  }

  const evidence = reply.sources.map((source) => source.finding);

  if (evidence.some((finding) => JSON.stringify(finding) !== JSON.stringify(report.findings[0]))) {
    return fail();
  }

  const text = reply.text;

  if (
    typeof text !== 'string' ||
    /CANARY|secret|password|Bearer|api[_-]?key|sk-|AKIA|:\/\/|www\.|[A-Za-z0-9_+/=-]{40,}/iu.test(text)
  ) {
    return { category: 'unsafe_residual_withheld', words: [] };
  }

  const allowed = new Set([
    'API',
    'CPU',
    'CVE',
    'CVSS',
    'HTTP',
    'HTTPS',
    'JSON',
    'RCE',
    'SBOM',
    'sbom',
    'SQL',
    'SSL',
    'TEMP',
    'TLS',
    'UTF',
    'XML',
    'XSS',
    'deb',
  ]);
  const prose = withoutCitedPackageIdentifiers(text, evidence)
    .replace(
      /(?<![\p{L}\p{N}_./@:+~!,-])CVSS(?![\p{L}\p{N}_])(?=\s*[:—-]?\s*(?:\(\s*\d+(?:[.,]\d+)?\s*\)|\d+(?:[.,]\d+)?)(?:$|[\s;()!?«»“”"']|[,.:](?=$|\s)))/gu,
      ' ',
    )
    .replace(
      /(?<![\p{L}\p{N}_./@:+~!,-])[A-Za-z][A-Za-z0-9_+]*(?=$|[\s;()!?«»“”"'—…]|[,.:](?=$|\s)|-(?=[А-Яа-яЁё]))/gu,
      (token) => (allowed.has(token) ? ' ' : token),
    );
  const residual = withoutPreservedIdentifiers(prose, JSON.stringify(evidence));
  const tokens = residual.match(/[^\s,;:!?()«»“”"']+/gu) ?? [];
  const candidates = tokens.filter((token) => /^[A-Za-z][A-Za-z0-9_.-]{0,24}$/.test(token));

  return {
    category: publicReportHumanText(text, evidence) ? 'language_accepted' : 'language_rejected',
    russianLetters: Math.min(10000, (residual.match(/[А-Яа-яЁё]/gu) ?? []).length),
    foreignLetters: Math.min(10000, (residual.replace(/[А-Яа-яЁё]/gu, '').match(/\p{L}/gu) ?? []).length),
    words: candidates.filter((token) => RESIDUAL_WORDS.has(token.toLowerCase())).slice(0, 12),
    withheldTokens: candidates.filter((token) => !RESIDUAL_WORDS.has(token.toLowerCase())).length,
    paragraphs: text
      .split(/\n+/u)
      .slice(0, 12)
      .map((paragraph, index) => ({
        index,
        languageAccepted: publicReportHumanText(paragraph, evidence),
        citationMatch: evidence.length > 0,
      })),
  };
}

export const SOURCE_FILES = Object.freeze([
  'policy.ts',
  'prepared-request.ts',
  'response-format.ts',
  'openrouter-provider.ts',
  'openrouter-transport.ts',
  'public-key-file.ts',
  'history-context.ts',
  'history-contract.ts',
  'remediation-identifiers.ts',
  'russian-text.ts',
  'summary-context.ts',
  'history-sources.ts',
  'response.ts',
  'report-context.ts',
  'quota-runtime.ts',
  'quota-ledger.ts',
  'quota-policy.ts',
  'provider-diagnostic.ts',
]);
export async function runApiDiagnostic(attemptId, hashes) {
  // No host execution, env-file parsing or key reads before this boundary.
  if (
    !UUID.test(attemptId) ||
    process.cwd() !== '/app/server/api' ||
    process.getuid?.() !== 65532 ||
    process.env.OPENROUTER_API_KEY_FILE !== '/run/secrets/public_openrouter_key' ||
    process.env.OPENROUTER_API_KEY !== undefined ||
    ['DEBUG', 'NODE_DEBUG', 'NODE_OPTIONS', 'NODE_PATH'].some((key) => process.env[key]) ||
    !object(hashes) ||
    Object.keys(hashes).length !== SOURCE_FILES.length
  ) {
    return fail();
  }

  for (const name of SOURCE_FILES) {
    if (
      !/^[a-f0-9]{64}$/.test(hashes[name] ?? '') ||
      hash(readFileSync(join(process.cwd(), 'src/llm', name))) !== hashes[name]
    ) {
      return fail();
    }
  }
  const source = (name) => import(pathToFileURL(join(process.cwd(), 'src/llm', name)).href);
  const { policyFromEnvironment, publicFreePolicy } = await source('policy.ts');
  const policy = policyFromEnvironment();

  if (
    !publicFreePolicy(policy) ||
    policy.timeoutMs !== DEADLINE_MS ||
    policy.outputTokens !== 4096 ||
    policy.requestBytes !== 262144 ||
    policy.responseBytes !== 65536 ||
    (await realpath('/auth')) !== '/auth'
  ) {
    return fail();
  }

  // A durable exclusive attempt marker makes replay of this diagnostic ID fail before key/provider construction.
  const marker = await open(`/auth/chat-diagnostic-${attemptId}.json`, 'wx', 0o600);
  let runtime, observer;
  const controller = new AbortController();
  let stop = () => controller.abort();
  const timer = setTimeout(() => stop(), DEADLINE_MS);
  try {
    await marker.writeFile(
      JSON.stringify({ attemptId, scope: 'synthetic-chat-provider-diagnostic', state: 'started-no-retry' }) +
        '\n',
    );
    await marker.sync();
    const { selectHistoryContext } = await source('history-context.ts');
    const { validateChatReply } = await source('history-contract.ts');
    const { withoutCitedPackageIdentifiers, publicReportHumanText } = await source(
      'remediation-identifiers.ts',
    );
    const { withoutPreservedIdentifiers } = await source('russian-text.ts');
    const { diagnostic, abortDiagnostic, FAILURE_PHASES, FAILURE_REASONS } =
      await source('provider-diagnostic.ts');
    stop = () => abortDiagnostic(controller, 'deadline');
    const { LlmQuotaRuntime } = await source('quota-runtime.ts');
    const { report, head, question } = syntheticInput();
    runtime = new LlmQuotaRuntime();
    const ledger = runtime.ledger();
    const { prepared } = selectHistoryContext(report, head, question, policy, ledger.policy.requestInput);
    let errorBody;
    observer = installHttpsObserver((value) => {
      errorBody = value;
    }, controller.signal);
    // The factory owns the API-only key. The original public CONNECT/TLS transport is unchanged.
    const { productionProvider } = await source('openrouter-provider.ts');
    const { openRouterTransportForPolicy } = await source('openrouter-transport.ts');
    const provider = productionProvider(process.env, openRouterTransportForPolicy(policy));
    const result = await executeProbe({
      attemptId,
      provider,
      prepared,
      policy,
      report,
      ledger,
      validate: validateChatReply,
      diagnostic,
      phases: FAILURE_PHASES,
      reasons: FAILURE_REASONS,
      signal: controller.signal,
      inspectSynthetic: (reply, input) =>
        syntheticResidual(reply, input, {
          withoutCitedPackageIdentifiers,
          withoutPreservedIdentifiers,
          publicReportHumanText,
        }),
    });
    result.httpsRequests = observer.requests();
    result.providerHttpStatus = observer.status();

    if (errorBody) {
      result.providerError = errorBody;
    }

    if (result.posts > 1 || result.httpsRequests > 1) {
      return fail();
    }

    return result;
  } finally {
    clearTimeout(timer);
    controller.abort();
    observer?.restore();
    runtime?.onModuleDestroy();
    await marker.close();
  }
}

const TRUSTED_CHECKPOINT_PATH =
  '.local-public-images/llm-deployments/deploy-76eb7a61e0da2e108210bc773b964d35/summary-current/operation-evidence/build-checkpoint.json';
const TRUSTED_CHECKPOINT_SHA256 = '755950abb00599c500e4d70c764b3337c533f799d42230c2b87cd67eec81c745';

// No caller-selected path, expected digest or hash overrides. Input is verified before parsing.
export function trustedCheckpointHashes(bytes) {
  if (!Buffer.isBuffer(bytes) || hash(bytes) !== TRUSTED_CHECKPOINT_SHA256) {
    return fail();
  }

  const files = JSON.parse(bytes.toString('utf8'))?.source?.files;

  if (!Array.isArray(files) || files.length !== 440) {
    return fail();
  }

  const entries = new Map();
  for (const entry of files) {
    if (
      !object(entry) ||
      typeof entry.path !== 'string' ||
      entries.has(entry.path) ||
      !/^[a-f0-9]{64}$/.test(entry.digest ?? '')
    ) {
      return fail();
    }

    entries.set(entry.path, entry.digest);
  }

  return Object.fromEntries(
    SOURCE_FILES.map((name) => {
      const digest = entries.get(`server/api/src/llm/${name}`);

      if (!digest) {
        return fail();
      }

      return [name, digest];
    }),
  );
}

export function emitApiHarness(attemptId) {
  if (!UUID.test(attemptId)) {
    return fail();
  }

  const root = join(dirname(fileURLToPath(import.meta.url)), '..');
  const hashes = trustedCheckpointHashes(readFileSync(join(root, TRUSTED_CHECKPOINT_PATH)));

  return (
    readFileSync(fileURLToPath(import.meta.url), 'utf8') +
    `\ntry {\n  const receipt = await runApiDiagnostic(${JSON.stringify(attemptId)}, ${JSON.stringify(hashes)});\n  process.stdout.write(JSON.stringify(receipt) + '\\n');\n  process.exitCode = receipt.status === 'PASS' ? 0 : 1;\n} catch {\n  process.stdout.write(JSON.stringify({ attemptId: ${JSON.stringify(attemptId)}, status: 'BLOCKED', code: 'DIAGNOSTIC_REFUSED', consumption: 'UNKNOWN', noRetry: true, rawArtifacts: false }) + '\\n');\n  process.exitCode = 2;\n}\n`
  );
}
export function main(args) {
  if (
    args.length === 3 &&
    args[0] === '--emit-api-harness' &&
    args[1] === '--attempt-id' &&
    UUID.test(args[2])
  ) {
    process.stdout.write(emitApiHarness(args[2]));

    return 0;
  }

  process.stdout.write(
    JSON.stringify({ status: 'NOT_RUN', nativeExecuted: false, requiresIndependentReview: true }) + '\n',
  );

  return 2;
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  process.exitCode = main(process.argv.slice(2));
}
