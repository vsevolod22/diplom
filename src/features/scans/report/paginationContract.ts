export type PageDescription = {
  checked: boolean;
  uncheckedStatus?: string;
  identity: string;
  rowIds: string[];
  rowFingerprint: string;
  total: number | null;
  wholeTotal?: number | null;
  offset?: number;
  nextCursor: string | null;
};
export class ReportIdentityError extends Error {}
