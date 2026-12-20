export type GitHubCommitReference = Readonly<{
  owner: string;
  repository: string;
  commitSha: string;
  url: string;
}>;

// Match the raw string so URL parsing cannot silently normalize other forms.
const commitUrlPattern =
  /^https:\/\/github\.com\/([A-Za-z0-9](?:[A-Za-z0-9]|-(?=[A-Za-z0-9])){0,38})\/([A-Za-z0-9._-]{1,100})\/commit\/([0-9A-Fa-f]{40})$/;

export function parseGitHubCommitUrl(input: unknown): GitHubCommitReference | null {
  if (typeof input !== 'string') {
    return null;
  }

  const match = commitUrlPattern.exec(input);

  if (!match) {
    return null;
  }

  const [, rawOwner, rawRepository, rawSha] = match;
  const repository = rawRepository.toLowerCase();

  if (repository === '.' || repository === '..' || repository.endsWith('.git')) {
    return null;
  }

  const owner = rawOwner.toLowerCase();
  const commitSha = rawSha.toLowerCase();

  return {
    owner,
    repository,
    commitSha,
    url: `https://github.com/${owner}/${repository}/commit/${commitSha}`,
  };
}
