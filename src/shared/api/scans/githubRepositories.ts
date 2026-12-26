import { z } from 'zod';
import { retryAfterDeadline } from '../auth/retryAfter';
import { canonicalGitHubCommitUrl } from './githubScanTransport';

export function repositoryName(input: string): string | null {
  const match = /^(?:(?:https:\/\/)?github\.com\/)?([\w-]+\/[\w.-]+?)\/?$/i.exec(input.trim());

  if (!match) {
    return null;
  }

  const name = match[1].replace(/\.git$/i, '').toLowerCase();

  return canonicalGitHubCommitUrl(`https://github.com/${name}/commit/${'0'.repeat(40)}`) ? name : null;
}

const SEARCH_PAGE_SIZE = 6;
const SEARCH_RESULT_LIMIT = 1000;

const publicRepo = z.object({
  full_name: z.string(),
  private: z.literal(false),
  default_branch: z.string().min(1),
});
const searchResponse = z.object({
  total_count: z.number(),
  incomplete_results: z.boolean().optional(),
  items: z.array(publicRepo.extend({ stargazers_count: z.number(), language: z.string().nullable() })),
});

export class GitHubReadLimit extends Error {
  constructor(readonly retryAt: number) {
    super('GitHub ограничил запросы.');
  }
}

function readLimitError(response: Response): Error {
  const reset = response.headers.get('x-ratelimit-reset');
  const resetAt =
    response.headers.get('x-ratelimit-remaining') === '0' && reset && /^\d+$/.test(reset)
      ? Number(reset) * 1000
      : 0;
  const retryAt = retryAfterDeadline(response) ?? resetAt;

  if (Number.isSafeInteger(retryAt) && retryAt > Date.now()) {
    return new GitHubReadLimit(retryAt);
  }

  return new Error('GitHub ограничил запросы. Повторите позже или вставьте ссылку на коммит.');
}

async function get(path: string, signal: AbortSignal): Promise<unknown> {
  const response = await fetch(`https://api.github.com/${path}`, {
    credentials: 'omit',
    referrerPolicy: 'no-referrer',
    redirect: 'error',
    cache: 'no-store',
    signal: AbortSignal.any([signal, AbortSignal.timeout(12000)]),
  });

  if (response.status === 403 || response.status === 429) {
    throw readLimitError(response);
  }

  if (response.status === 404 || response.status === 409) {
    throw new Error('Репозиторий или ветка недоступны. Проверьте адрес и наличие коммитов.');
  }

  if (!response.ok) {
    throw new Error('GitHub не ответил. Повторите запрос позже.');
  }

  return response.json();
}

export async function resolveRepository(name: string, signal: AbortSignal) {
  if (repositoryName(name) !== name) {
    throw new Error('Проверьте адрес репозитория.');
  }

  const repo = publicRepo.parse(await get(`repos/${name}`, signal));

  if (repo.full_name.toLowerCase() !== name) {
    throw new Error('GitHub вернул другой репозиторий.');
  }

  const branch = repo.default_branch;
  const path = branch.split('/').map(encodeURIComponent).join('/');
  const ref = z
    .object({
      ref: z.literal(`refs/heads/${branch}`),
      object: z.object({ type: z.literal('commit'), sha: z.string() }),
    })
    .parse(await get(`repos/${name}/git/ref/heads/${path}`, signal));
  const commitUrl = canonicalGitHubCommitUrl(`https://github.com/${name}/commit/${ref.object.sha}`);

  if (!commitUrl) {
    throw new Error('GitHub не вернул полный SHA коммита.');
  }

  return { branch, commitUrl };
}

export async function searchRepositories(query: string, page: number, signal: AbortSignal) {
  const params = new URLSearchParams({
    q: `${query} is:public`,
    per_page: String(SEARCH_PAGE_SIZE),
    page: String(page),
  });
  const data = searchResponse.parse(await get(`search/repositories?${params}`, signal));

  return {
    page,
    incomplete: data.incomplete_results === true,
    items: data.items.filter((repo) => repositoryName(repo.full_name) === repo.full_name.toLowerCase()),
    more:
      page * SEARCH_PAGE_SIZE < Math.min(SEARCH_RESULT_LIMIT, data.total_count) &&
      data.items.length === SEARCH_PAGE_SIZE,
  };
}
