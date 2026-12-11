const scannerTypes = {
  'package-lock.json': 'npm',
  'pnpm-lock.yaml': 'pnpm',
  'yarn.lock': 'yarn',
  'bun.lock': 'bun',
} as const;

export type GitHubDependencyLockType = (typeof scannerTypes)[keyof typeof scannerTypes];

export function githubDependencyLockType(name: string): GitHubDependencyLockType | undefined {
  return Object.hasOwn(scannerTypes, name) ? scannerTypes[name as keyof typeof scannerTypes] : undefined;
}

export function isGitHubDependencyLockName(name: string): boolean {
  return (
    githubDependencyLockType(name) !== undefined ||
    name === 'go.sum' ||
    name === 'npm-shrinkwrap.json' ||
    /(?:\.lock(?:b|file)?|[-.]lock\.(?:json|ya?ml))$/i.test(name)
  );
}
