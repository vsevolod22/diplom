import type { LlmFinding } from '@/shared/api/scans/llmFindingContract';
type CitedNameFinding = Pick<LlmFinding, 'check'> & { packageName?: string };

const perlPackages = new Set(['perl', 'perl-base']);
const zlibPackages = new Set(['zlib', 'zlib1g']);
const alias = /(?<![\p{L}\p{M}\p{N}_./-])(?:п[еёэ]рл|злиб)(?![\p{L}\p{M}\p{N}_/-]|\.[\p{L}\p{M}\p{N}])/giu;

function uniquePackage(names: Set<string>, family: Set<string>) {
  const matches = [...names].filter((name) => family.has(name));

  return matches.length === 1 ? matches[0] : undefined;
}

/** Display repair for known aliases; never substitute a name not present in this text's citations. */
export function clarifyCitedPackageNames(text: string, findings: readonly (CitedNameFinding | undefined)[]) {
  if (!/[пз]/i.test(text) || /`{3,}|~{3,}/.test(text)) {
    return text;
  }

  const names = new Set<string>();
  for (const finding of findings) {
    if (finding?.check === 'vuln' && finding.packageName) {
      names.add(finding.packageName);
    }
  }
  const perl = uniquePackage(names, perlPackages);
  const zlib = uniquePackage(names, zlibPackages);

  if (!perl && !zlib) {
    return text;
  }

  return text.replace(alias, (match) => (match.toLowerCase() === 'злиб' ? zlib : perl) ?? match);
}
