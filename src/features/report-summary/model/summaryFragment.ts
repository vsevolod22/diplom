const prefix = 'scan-summary-';

export const summaryContextId = `${prefix}context`;
export const summaryParagraphId = (number: number) => `${prefix}paragraph-${number}`;
export const summarySourcesId = (number: number) => `${summaryParagraphId(number)}-sources`;

export function summaryFragmentId(hash: string): string | null {
  if (!hash.startsWith(`#${prefix}`)) {
    return null;
  }

  const suffix = hash.slice(prefix.length + 1);

  return suffix === 'context' || /^paragraph-[1-9]\d*(?:-sources)?$/.test(suffix) ? hash.slice(1) : null;
}
