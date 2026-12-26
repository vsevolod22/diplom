import { useEffect, useState } from 'react';
import type { ScanWait } from '@/shared/api/scans/eligibilityClient';
import type { CreateRefusal } from '@/shared/api/scans/pendingCreateIntent';

export function useCreateWait(createRefusal: CreateRefusal | null, eligibilityWait: ScanWait | null) {
  // Both limits block launch, so the countdown must reach the later deadline.
  const admissionWait: ScanWait | null =
    createRefusal && 'retryAt' in createRefusal
      ? { reason: 'admission', until: createRefusal.retryAt, localPause: createRefusal.localPause }
      : null;
  const wait =
    admissionWait && (!eligibilityWait || admissionWait.until >= eligibilityWait.until)
      ? admissionWait
      : eligibilityWait;
  const refusalLabel = createRefusal?.priorUnknown
    ? 'Повтор отклонён. Результат первой попытки неизвестен. Проверьте историю.'
    : 'Скан не создан.';
  const waitLabel = wait
    ? {
        admission: `${refusalLabel} ${createRefusal?.reason === 'capacity' ? 'Достигнут лимит запуска сканов.' : 'Сервис ограничил запросы на запуск.'}`,
        capacity: 'Сервис временно ограничил проверки доступности.',
        concurrency: 'Сервис занят: новый запрос проверки доступности не принят.',
        rate: 'Слишком много запросов на проверку доступности.',
      }[wait.reason]
    : '';
  const waitUntil = wait?.until;
  const [, refreshWait] = useState(0);
  useEffect(() => {
    if (waitUntil === undefined) {
      return;
    }

    let timer: number | undefined;
    function scheduleTick(until: number) {
      const remaining = until - Date.now();

      if (remaining <= 0) {
        return;
      }

      timer = window.setTimeout(
        () => {
          refreshWait((value) => value + 1);
          scheduleTick(until);
        },
        remaining % 1000 || 1000,
      );
    }

    scheduleTick(waitUntil);

    return () => window.clearTimeout(timer);
  }, [waitUntil]);
  const now = Date.now();
  const waitSeconds = waitUntil === undefined ? 0 : Math.max(0, Math.ceil((waitUntil - now) / 1000));
  const eligibilityWaiting = !!eligibilityWait && eligibilityWait.until > now;
  const admissionWaiting = !!admissionWait && admissionWait.until > now;

  return { wait, waitLabel, waitSeconds, refusalLabel, eligibilityWaiting, admissionWaiting };
}
