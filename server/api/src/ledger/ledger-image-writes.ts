import type Database from 'better-sqlite3';
import type { ImageSbom } from '../worker/cyclonedx-components.js';
import type { SecretFinding } from '../worker/secret-findings.js';
import type { VulnFinding } from '../worker/vuln-findings.js';

// Single-check and combined writes bind the same columns. The ledger prepares
// each statement inside the active attempt's transaction, in publication order.
type Insert = Pick<Database.Statement, 'run'>;

export function insertSecretFindings(insert: Insert, scanId: string, findings: SecretFinding[]): void {
  for (const finding of findings) {
    insert.run(scanId, finding.findingId, finding.ruleId, finding.line, finding.evidenceRef);
  }
}

export function insertSbomResult(
  insert: Insert,
  scanId: string,
  result: { sbom: ImageSbom; scannerVersion: string },
): void {
  insert.run(
    scanId,
    result.sbom.image,
    result.sbom.platform,
    result.sbom.os.name,
    result.sbom.os.version,
    result.sbom.components.length,
    result.scannerVersion,
  );
}

export function insertSbomComponents(
  insert: Insert,
  scanId: string,
  components: ImageSbom['components'],
): void {
  components.forEach((component, ordinal) =>
    insert.run(scanId, ordinal, component.ecosystem, component.name, component.version),
  );
}

export function insertVulnFindings(insert: Insert, scanId: string, findings: VulnFinding[]): void {
  findings.forEach((finding, ordinal) =>
    insert.run(
      scanId,
      ordinal,
      finding.findingId,
      finding.cveId,
      finding.ecosystem,
      finding.packageName,
      finding.installedVersion,
      finding.severity,
      JSON.stringify(finding.severitySources),
      finding.provenanceRef,
      finding.fixedVersion,
      finding.advisory == null ? null : JSON.stringify(finding.advisory),
    ),
  );
}
