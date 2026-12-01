const fs = require('node:fs');
const path = require('node:path');

const reportPath = path.resolve(__dirname, '../../../docs/kubb/manual-api-audit.md');
const requiredDomains = ['auth', 'projects', 'company', 'meetings', 'ai-chat', 'notifications', 'integrations'];

describe('TASK-051 manual API audit report', () => {
  let report;

  beforeAll(() => {
    report = fs.readFileSync(reportPath, 'utf8');
  });

  test('contains required domain coverage and PASS result', () => {
    requiredDomains.forEach((domain) => {
      expect(report).toContain(`- ${domain}: covered`);
    });

    expect(report).toContain('- result: **PASS**');
  });

  test('contains migration map with READY/GAP statuses', () => {
    requiredDomains.forEach((domain) => {
      expect(report).toContain(`## Domain: ${domain}`);
    });

    expect(report).toContain('`READY` (schema path/method присутствует)');
    expect(report).toContain('`GAP` (нет endpoint в current OpenAPI schema)');
  });
});
