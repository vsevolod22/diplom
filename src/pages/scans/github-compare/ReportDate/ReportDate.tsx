import { gitHubComparisonDate } from '../githubComparison';

export function ReportDate({ value }: { value: string }) {
  return <time dateTime={value}>{gitHubComparisonDate.format(new Date(value))}</time>;
}
