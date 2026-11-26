import { QueryClient } from '@tanstack/react-query';
import { transitionScanSession } from '@/shared/api/auth/scanSession';

// A synthetic session driver, not a replacement SummaryScope/client/route renderer.
export function changeSyntheticSession(subject: string | null) {
  transitionScanSession(subject, new QueryClient(), true);
}
