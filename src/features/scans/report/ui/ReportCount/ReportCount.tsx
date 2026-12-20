const countForms = {
  finding: ['находка', 'находки', 'находок'],
  remark: ['замечание', 'замечания', 'замечаний'],
  package: ['пакет', 'пакета', 'пакетов'],
} as const;

export type ReportCountUnit = keyof typeof countForms;

export function ReportCount({
  value,
  unit,
  emphasize = false,
}: {
  value: number;
  unit: ReportCountUnit;
  emphasize?: boolean;
}) {
  const lastHundred = value % 100;
  const lastDigit = value % 10;
  const form =
    lastHundred >= 11 && lastHundred <= 14
      ? 2
      : lastDigit === 1
        ? 0
        : lastDigit >= 2 && lastDigit <= 4
          ? 1
          : 2;

  return (
    <>
      {emphasize ? <strong>{value}</strong> : value} {countForms[unit][form]}
    </>
  );
}
