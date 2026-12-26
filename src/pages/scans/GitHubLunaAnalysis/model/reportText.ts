function plural(count: number, one: string, few: string, many: string) {
  const mod10 = count % 10;
  const mod100 = count % 100;

  if (mod10 === 1 && mod100 !== 11) {
    return one;
  }

  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) {
    return few;
  }

  return many;
}

export const countLabel = (count: number, one: string, few: string, many: string) =>
  `${count} ${plural(count, one, few, many)}`;

export function commitBinding(commitUrl: string) {
  const match = /^https:\/\/github\.com\/([^/]+)\/([^/]+)\/commit\/([0-9a-f]{40})$/.exec(commitUrl);

  if (!match) {
    return { repository: commitUrl, sha: '' };
  }

  return { repository: `${match[1]}/${match[2]}`, sha: match[3] };
}
