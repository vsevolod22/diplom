import { scanCheckLabels } from '@/features/scans/scanProgressPresentation';
import type { FormValues } from '../../scanCreateSchema';

export type CheckSet = Readonly<FormValues['checks']>;

export function sameChecks(left: CheckSet, right: CheckSet) {
  return left.length === right.length && left.every((check, index) => check === right[index]);
}

export function checkSetLabel(checks: CheckSet) {
  return checks.map((check) => scanCheckLabels[check]).join(' + ');
}
