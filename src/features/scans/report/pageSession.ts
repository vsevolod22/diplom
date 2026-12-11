import { createContext } from 'react';
import type { ScanAccessError } from '@/shared/api/scans/httpScanTransport';

export const ReportPageSessionExpiryContext = createContext<((error: ScanAccessError) => void) | null>(null);
