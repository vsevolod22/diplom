import type { AnalystReview } from '@/shared/api/scans/analystReview';
import { utcDateAfter } from './reviewDates';
import type { View } from './reviewState';

const limitMessage = 'Достигнут лимит истории (20 решений). Сохранение отключено.';
export const decisionLabels = { track: 'Отслеживать', exception: 'Временное исключение' } as const;

function reviewStatus(review: AnalystReview | null, day: number) {
  if (!review) {
    return null;
  }

  const entry = review.history.at(-1);

  if (review.state === 'due' || (entry && entry.reviewOn <= utcDateAfter(day, 0))) {
    return 'Срок пересмотра наступил.';
  }

  if (review.state === 'unreviewed') {
    return 'Решение ещё не принято.';
  }

  return entry?.decision === 'exception' ? 'Действует временное исключение.' : 'Находка отслеживается.';
}

export function statusMessage({ phase, review, capped }: View, day: number) {
  const status = reviewStatus(review, day);
  const readyMessage = [status, capped ? limitMessage : null].filter(Boolean).join(' ');
  switch (phase) {
    case 'idle':
      return null;
    case 'reading':
      return 'Загружаем историю решений…';
    case 'saving':
      return 'Сохраняем решение…';
    case 'saved':
      return `Решение сохранено. ${readyMessage}`;
    case 'ready':
      return readyMessage;
    case 'limit':
      return limitMessage;
    case 'access-lost':
      return 'Находка или доступ к решению недоступны. История и черновик очищены.';
    case 'conflict':
      return 'Конфликт версий. Обновите историю и проверьте последнее решение перед отправкой.';
    case 'disabled':
      return 'Решения аналитика сейчас недоступны. Сохранение отключено. Исходная находка остаётся в отчёте.';
    case 'mismatch':
      return 'Ответ не соответствует снимку находки или его версии. Обновите историю перед сохранением.';
    case 'read-error':
      return 'Не удалось загрузить историю. Попробуйте обновить её.';
    case 'save-unconfirmed':
      return 'Сохранение не подтверждено. Обновите историю перед новой отправкой.';
  }
}
