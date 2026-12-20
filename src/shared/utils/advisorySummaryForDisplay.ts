const duplicatePrefix = /^((?:@[\w.-]+\/)?[\w.-]+): +(?=\1: )/;

// Keep the original text in the report, exports and chat citations.
export function advisorySummaryForDisplay({ summary }: { packageName: string; summary?: string }) {
  let title = summary;
  while (title && duplicatePrefix.test(title)) {
    title = title.replace(duplicatePrefix, '');
  }

  return title;
}
