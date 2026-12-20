import assert from 'node:assert/strict';
import test from 'node:test';
import { HttpException } from '@nestjs/common';
import { PUBLIC_IMAGE_PROFILE } from '../../oci/public-image-policy.js';
import { reportBinding, validateChatReply } from '../history-contract.js';
import {
  finiteGroundingWitness,
  rightBoundary,
  tokenWitness,
  GROUNDING_SOURCE_RELATIONS,
  GROUNDING_LEXICAL_CLASSES,
  GROUNDING_BOUNDARY_CLASSES,
  type GroundingWitness,
} from '../grounding-witness.js';
import {
  carryDiagnostic,
  diagnose,
  diagnoseGrounding,
  diagnosticHeaders,
  groundingDiagnostic,
  type GroundingPredicate,
} from '../provider-diagnostic.js';
import {
  remediationGroundingRejection,
  remediationGroundingFailure,
  groundedRemediationText,
} from '../remediation-identifiers.js';
import { advisoryGroundingWitness, advisoryIdentifiers, groundedIdentifiers } from '../russian-text.js';
import { validateReply } from '../response.js';
import type { ReportContext, SafeFinding } from '../report-context.js';
import { fixtureReport } from './fixtures.js';

const finding: SafeFinding = {
  check: 'vuln',
  findingId: `vuln-${'a'.repeat(64)}`,
  severity: 'HIGH',
  cveId: 'CVE-2026-1234',
  identifierKind: 'cve',
  ecosystem: 'deb',
  packageName: 'libc6',
  installedVersion: '1.2.3-beta.1',
  fixedVersion: null,
  fixedVersionReported: false,
  assessments: [
    { cvss: { scoreState: 'available', reportedScore: 9.8, versionState: 'available', version: '3.1' } },
  ],
};
const report: ReportContext = { ...fixtureReport, profile: PUBLIC_IMAGE_PROFILE, findings: [finding] };
const witness = (
  sourceRelation: GroundingWitness['sourceRelation'],
  lexicalClass: GroundingWitness['lexicalClass'],
  boundaryClass: GroundingWitness['boundaryClass'],
): GroundingWitness => ({ sourceRelation, lexicalClass, boundaryClass });
const unknown = witness('indeterminate', 'indeterminate', 'indeterminate');
const headers = (predicate: GroundingPredicate, index: number, observed?: GroundingWitness) => ({
  'X-LLM-Failure-Phase': 'grounding',
  'X-LLM-Failure-Reason': 'unknown_identifier',
  'X-LLM-Grounding-Predicate': predicate,
  'X-LLM-Grounding-Index': String(index),
  ...(observed
    ? {
        'X-LLM-Grounding-Source-Relation': observed.sourceRelation,
        'X-LLM-Grounding-Lexical-Class': observed.lexicalClass,
        'X-LLM-Grounding-Boundary-Class': observed.boundaryClass,
      }
    : {}),
});
function errorFrom(action: () => unknown): HttpException {
  try {
    action();
  } catch (error) {
    assert.ok(error instanceof HttpException);
    assert.equal(error.getStatus(), 502);
    assert.deepEqual(error.getResponse(), { errorCode: 'LLM_INVALID_RESPONSE' });

    return error;
  }

  return assert.fail('expected validation rejection');
}

function summary(texts: string[], context = report) {
  return validateReply(
    {
      ...reportBinding(context),
      hypotheses: texts.map((text) => ({ text, citations: [finding.findingId] })),
    },
    context,
    true,
  );
}

const vectors = [
  ['Версия CVSS: 9.9', 'cvss_version', witness('no_cited_value_match', 'unsigned_decimal', 'end')],
  [
    'Пакет OtherPackage;',
    'package_label',
    witness('no_cited_value_match', 'ascii_identity', 'sentence_punctuation'),
  ],
  ['Версия 99.99.99', 'version_label', witness('no_cited_value_match', 'dotted_numeric', 'end')],
  [
    'Обновите libc6 до 2—затем проверить.',
    'update_target',
    witness('no_cited_value_match', 'unsigned_decimal', 'typography'),
  ],
  [
    'Сканер сообщил CVSS (9.8)…',
    'score_boundary',
    witness('cited_value_match', 'unsigned_decimal', 'typography'),
  ],
  ['CVSS (-2)', 'score_value', witness('indeterminate', 'signed_decimal', 'end')],
  ['CVSS (-2). CVSS (', 'score_parentheses', unknown],
  ['Сканер сообщил CVSS (9.9)', 'score_value', witness('no_cited_value_match', 'unsigned_decimal', 'end')],
  ['Проверить ~…', 'unmasked_tilde', witness('indeterminate', 'tilde', 'typography')],
  [
    'Проверить 99.99;',
    'unmasked_dotted_number',
    witness('no_cited_value_match', 'unsigned_decimal', 'sentence_punctuation'),
  ],
  [
    'Проверить 1.2.3-beta.1/path.',
    'unmasked_dotted_number',
    witness('indeterminate', 'dotted_numeric', 'identity_continuation'),
  ],
] as const;
for (const [text, predicate, observed] of vectors) {
  test(`rejecting witness is finite and preserves acceptance: ${text}`, () => {
    const before = structuredClone(report),
      expected = { predicate, witness: observed };
    const rejection = remediationGroundingRejection(text, [finding]);
    assert.deepEqual(rejection, expected);
    assert.ok(Object.isFrozen(rejection));
    assert.ok(Object.isFrozen(rejection.witness));
    assert.equal(remediationGroundingFailure(text, [finding]), predicate);
    assert.equal(groundedRemediationText(text, [finding]), false);
    const chat = errorFrom(() =>
      validateChatReply({ ...reportBinding(report), text, citations: [finding.findingId] }, report, true),
    );
    assert.deepEqual(diagnosticHeaders(chat), headers(predicate, 0, observed));
    const error = errorFrom(() => summary(['Проверить libc6.', text]));
    assert.deepEqual(
      diagnosticHeaders(error),
      predicate === 'unmasked_tilde'
        ? { 'X-LLM-Failure-Phase': 'content', 'X-LLM-Failure-Reason': 'invalid_content' }
        : headers(predicate, 1, observed),
    );
    assert.deepEqual(report, before);
  });
}

test('first stored rejection wins within each pass; parentheses scan precedes ordinary score scan and unfinished parentheses override stored score failure', () => {
  for (const [text, predicate, observed] of [
    [
      'CVSS 9.9. CVSS (9.8)…',
      'score_boundary',
      witness('cited_value_match', 'unsigned_decimal', 'typography'),
    ],
    [
      'CVSS (9.8)… CVSS (-2)',
      'score_boundary',
      witness('cited_value_match', 'unsigned_decimal', 'typography'),
    ],
    [
      'CVSS (-2). CVSS (9.8)…',
      'score_value',
      witness('indeterminate', 'signed_decimal', 'sentence_punctuation'),
    ],
    ['CVSS (-2). CVSS (', 'score_parentheses', unknown],
    [
      'Версия 99.99.99; Пакет OtherPackage',
      'version_label',
      witness('no_cited_value_match', 'dotted_numeric', 'sentence_punctuation'),
    ],
    [
      'Пакет OtherPackage; Версия CVSS: 9.9',
      'cvss_version',
      witness('no_cited_value_match', 'unsigned_decimal', 'end'),
    ],
    [
      'Версия CVSS: 9.9; Версия CVSS: 99.99.99',
      'cvss_version',
      witness('no_cited_value_match', 'unsigned_decimal', 'sentence_punctuation'),
    ],
  ] as const) {
    assert.deepEqual(remediationGroundingRejection(text, [finding]), { predicate, witness: observed });
  }
  assert.deepEqual(
    diagnosticHeaders(errorFrom(() => summary(['CVSS (-2)', 'Пакет OtherPackage']))),
    headers('score_value', 0, witness('indeterminate', 'signed_decimal', 'end')),
  );
});

test('only rejecting check evidence authorizes source relation; package versions, scores, wrong check and uncited findings cannot substitute', () => {
  const noScore: SafeFinding = { ...finding, installedVersion: '9.8', assessments: [] };
  assert.deepEqual(remediationGroundingRejection('Проверить 9.8/path.', [noScore]), {
    predicate: 'unmasked_dotted_number',
    witness: witness('indeterminate', 'unsigned_decimal', 'identity_continuation'),
  });
  assert.deepEqual(remediationGroundingRejection('CVSS (9.8)…', [noScore]), {
    predicate: 'score_value',
    witness: witness('no_cited_value_match', 'unsigned_decimal', 'typography'),
  });
  assert.deepEqual(remediationGroundingRejection('Версия 9.8', [finding]), {
    predicate: 'version_label',
    witness: witness('no_cited_value_match', 'unsigned_decimal', 'end'),
  });
  assert.deepEqual(
    remediationGroundingRejection('Версия CVSS: 3.1', [{ ...noScore, installedVersion: '3.1' }]),
    {
      predicate: 'cvss_version',
      witness: witness('no_cited_value_match', 'unsigned_decimal', 'end'),
    },
  );
  for (const candidate of [
    { ...finding, check: 'config' },
    { ...finding, assessments: [{ cvss: { scoreState: 'missing', reportedScore: 9.8 } }] },
    { ...finding, assessments: [], arbitrary: { reportedScore: 9.8 } },
  ] satisfies SafeFinding[]) {
    assert.deepEqual(remediationGroundingRejection('CVSS (9.8)…', [candidate]), {
      predicate: 'score_value',
      witness: witness('no_cited_value_match', 'unsigned_decimal', 'typography'),
    });
  }
  const other: SafeFinding = { ...finding, findingId: `vuln-${'b'.repeat(64)}` };
  const context = { ...report, findings: [noScore, other], findingCount: 2 };
  assert.deepEqual(
    diagnosticHeaders(errorFrom(() => summary(['CVSS (9.8)…'], context))),
    headers('score_value', 0, witness('no_cited_value_match', 'unsigned_decimal', 'typography')),
  );
  // Source equality is an observation, never acceptance: the boundary still rejects.
  assert.equal(groundedRemediationText('CVSS (9.8)…', [finding]), false);
});

test('advisory witness retains sorted-unique order and cannot infer a boundary from repeated occurrences', () => {
  const long = `CVE-${'A'.repeat(253)}`,
    short = 'CVE-ZZZ';
  const text = `Проверить ${short}. ${long}; ${long}…`;
  assert.deepEqual(advisoryIdentifiers(text), [long, short]);
  assert.deepEqual(
    advisoryGroundingWitness(text, []),
    witness('no_cited_value_match', 'indeterminate', 'indeterminate'),
  );
  assert.deepEqual(
    advisoryGroundingWitness(text, [long]),
    witness('no_cited_value_match', 'ascii_identity', 'indeterminate'),
  );
  assert.equal(groundedIdentifiers(text, [long, short]), true);
  assert.equal(advisoryGroundingWitness(text, [long, short]), undefined);
  assert.deepEqual(
    diagnosticHeaders(errorFrom(() => summary(['Проверить CVE-2099-9999.']))),
    headers('advisory_identifier', 0, witness('no_cited_value_match', 'ascii_identity', 'indeterminate')),
  );
});

test('lexical classifier caps at256 and right-edge classes are finite without normalizing tokens', () => {
  for (const [token, expected] of [
    ['9.8', 'unsigned_decimal'],
    ['9,8', 'unsigned_decimal'],
    ['-2', 'signed_decimal'],
    ['+2.5', 'signed_decimal'],
    ['1.2.3', 'dotted_numeric'],
    ['libc6', 'ascii_identity'],
    ['~', 'tilde'],
    ['', 'indeterminate'],
    ['АБВ', 'indeterminate'],
    ['a'.repeat(256), 'ascii_identity'],
    ['a'.repeat(257), 'indeterminate'],
  ] as const) {
    const value = tokenWitness(token, 'indeterminate', 'end');
    assert.deepEqual(value, witness('indeterminate', expected, 'end'));
    assert.ok(Object.isFrozen(value));
    assert.equal(Object.hasOwn(value, 'token'), false);
  }
  for (const [after, expected] of [
    ['', 'end'],
    [' далее', 'whitespace'],
    ['\n', 'whitespace'],
    ['…', 'typography'],
    ['—затем', 'typography'],
    ['.', 'sentence_punctuation'],
    [';далее', 'sentence_punctuation'],
    ['.evil', 'identity_continuation'],
    ['/path', 'identity_continuation'],
    ['@host', 'identity_continuation'],
    [':443', 'identity_continuation'],
    ['-extra', 'identity_continuation'],
    ['😀', 'other'],
  ] as const) {
    assert.equal(rightBoundary(after), expected, after);
  }
  assert.ok(
    Object.isFrozen(GROUNDING_SOURCE_RELATIONS) &&
      Object.isFrozen(GROUNDING_LEXICAL_CLASSES) &&
      Object.isFrozen(GROUNDING_BOUNDARY_CLASSES),
  );
});

test('factory copies and freezes the complete triple; carry preserves first cause without later witness enrichment', () => {
  const input = { ...witness('cited_value_match', 'unsigned_decimal', 'typography') };
  const finite = finiteGroundingWitness(input)!;
  assert.notEqual(finite, input);
  assert.ok(Object.isFrozen(finite));
  const source = diagnoseGrounding(
    Object.freeze(new Error('synthetic-private')),
    'score_boundary',
    11,
    input,
  );
  input.boundaryClass = 'other';
  const expected = witness('cited_value_match', 'unsigned_decimal', 'typography');
  assert.deepEqual(groundingDiagnostic(source), {
    predicate: 'score_boundary',
    index: 11,
    witness: expected,
  });
  assert.ok(Object.isFrozen(groundingDiagnostic(source)?.witness));
  const target = carryDiagnostic(source, Object.freeze(new Error()));
  assert.deepEqual(diagnosticHeaders(target), headers('score_boundary', 11, expected));
  assert.notEqual(groundingDiagnostic(target)?.witness, groundingDiagnostic(source)?.witness);
  diagnoseGrounding(source, 'score_value', 0, unknown);
  carryDiagnostic(diagnoseGrounding(new Error(), 'package_label', 0, unknown), target);
  assert.deepEqual(diagnosticHeaders(target), headers('score_boundary', 11, expected));
  for (const first of [
    diagnoseGrounding(new Error(), 'score_value', 0),
    diagnose(new Error(), 'grounding', 'unknown_identifier'),
    diagnose(new Error(), 'language', 'not_russian'),
    diagnose(new Error(), 'headers', 'http_error'),
  ]) {
    const before = diagnosticHeaders(first);
    carryDiagnostic(source, first);
    diagnoseGrounding(first, 'score_boundary', 0, expected);
    assert.deepEqual(diagnosticHeaders(first), before);
  }
  const spoof = { witness: expected, predicate: 'score_boundary', index: 11 };
  assert.deepEqual(diagnosticHeaders(spoof), {});
  assert.deepEqual(diagnosticHeaders(carryDiagnostic(spoof, new Error())), {});
  assert.doesNotMatch(
    JSON.stringify(source) + JSON.stringify(target),
    /synthetic-private|witness|unsigned_decimal|typography/,
  );
});

test('malformed/partial/accessor/extra-key witness drops atomically while preserving predicate and index; never invokes getters', () => {
  let reads = 0;
  const valid = witness('cited_value_match', 'unsigned_decimal', 'typography');
  const accessor = Object.defineProperty(
    { lexicalClass: valid.lexicalClass, boundaryClass: valid.boundaryClass },
    'sourceRelation',
    {
      enumerable: true,
      get() {
        reads++;
        throw new Error('synthetic-private-getter');
      },
    },
  );
  const inherited = Object.create(valid);
  const proxy = new Proxy(
    {},
    {
      ownKeys() {
        throw new Error('synthetic-private-proxy');
      },
    },
  );
  for (const candidate of [
    undefined,
    null,
    'cited_value_match',
    [],
    {},
    { sourceRelation: valid.sourceRelation },
    { sourceRelation: valid.sourceRelation, lexicalClass: valid.lexicalClass },
    { ...valid, sourceRelation: 'spoof' },
    { ...valid, lexicalClass: 1 },
    { ...valid, boundaryClass: 'raw\r\nInjected: yes' },
    { ...valid, token: 'synthetic-private-token' },
    { ...valid, raw: 'synthetic-private-raw' },
    { ...valid, hash: 'a'.repeat(64) },
    { ...valid, [Symbol('extra')]: 'synthetic-private' },
    accessor,
    inherited,
    proxy,
  ]) {
    assert.equal(finiteGroundingWitness(candidate), undefined);
    const error = diagnoseGrounding(new Error(), 'score_boundary', 2, candidate as GroundingWitness);
    assert.deepEqual(groundingDiagnostic(error), { predicate: 'score_boundary', index: 2 });
    assert.deepEqual(diagnosticHeaders(error), headers('score_boundary', 2));
    assert.deepEqual(diagnosticHeaders(carryDiagnostic(error, new Error())), headers('score_boundary', 2));
    diagnoseGrounding(error, 'score_boundary', 2, valid);
    assert.deepEqual(
      diagnosticHeaders(error),
      headers('score_boundary', 2),
      'first cause is not enriched later',
    );
  }
  assert.equal(reads, 0);
});
