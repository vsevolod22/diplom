export type ScanNotificationTone = 'success' | 'warning' | 'error' | 'info';

export type ScanNotificationItem = {
  id: string;
  title: string;
  target: string;
  detail?: string;
  scanId?: string;
  href: string;
  createdAt: string;
  read: boolean;
  tone: ScanNotificationTone;
};

export type NotificationCenterProps = {
  items: readonly ScanNotificationItem[];
  onRead: (id: string) => void;
  onReadAll: () => void;
  onClear: () => void;
  retrySave?: () => boolean;
};
