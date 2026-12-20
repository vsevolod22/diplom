export type Pair = { a: string; b: string };

export const pairSearch = ({ a, b }: Pair, finding?: string, reassessment = false) =>
  new URLSearchParams({
    a,
    b,
    ...(finding ? { finding } : {}),
    ...(reassessment ? { mode: 'db' } : {}),
  }).toString();

export function nextPairSearch(
  selection: Pair,
  committed: Pair,
  findingId: string | undefined,
  reassessment: boolean,
) {
  const reversedPair = selection.a === committed.b && selection.b === committed.a;
  const nextFindingId = selection.a === committed.a ? findingId : undefined;

  return pairSearch(selection, nextFindingId, reassessment && reversedPair);
}
