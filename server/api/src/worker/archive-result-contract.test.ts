import assert from 'node:assert/strict';
import test from 'node:test';
import { archiveProfileVersion, NGINX_SUPPORTED_CANDIDATE } from '../oci/bounded-image-archive.js';
import { validateArchiveReport } from './archive-result-contract.js';
import { publicReport } from './public-image-test-fixtures.js';

for (const profile of ['public', 'legacy'] as const) {
  test(`${profile} archive Secrets publication requires exactly the serializable DTO fields`, () => {
    const base = publicReport();
    const receipt =
      profile === 'public'
        ? base.receipt
        : {
            ...base.receipt,
            ...NGINX_SUPPORTED_CANDIDATE,
            profileVersion: archiveProfileVersion(NGINX_SUPPORTED_CANDIDATE),
            resourcePolicyVersion: 'nginx-archive-resources-v1',
            checksVersion: 'trivy-0.69.3-archive-v1',
          };
    const finding = {
      findingId: 'secret-0-0',
      ruleId: `rule-${'a'.repeat(16)}`,
      line: null,
      evidenceRef: 'result-0-secret-0',
    };
    const secret = { outcome: 'checked' as const, findings: [finding] };
    const validate = (value: typeof secret) =>
      validateArchiveReport({ ...base, receipt, secret: value }, ['secret']);

    validate(secret);
    validate({ ...secret, findings: [] });
    const invalid = {
      'extra result field': { ...secret, note: '' },
      'hidden result field': Object.defineProperty({ ...secret }, 'note', { value: '' }),
      'non-enumerable findings field': Object.defineProperty({ ...secret }, 'findings', {
        enumerable: false,
      }),
      'extra finding field': { ...secret, findings: [{ ...finding, note: '' }] },
      'non-enumerable line field': {
        ...secret,
        findings: [Object.defineProperty({ ...finding }, 'line', { enumerable: false })],
      },
      'extra array field': { ...secret, findings: Object.assign([finding], { note: '' }) },
    };
    for (const [label, value] of Object.entries(invalid)) {
      assert.throws(() => validate(value), { name: 'TypeError', message: 'Invalid archive result' }, label);
    }
  });
}
