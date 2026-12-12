import { expect, it } from 'vitest';
import { chatAnswerText } from '@/features/report-chat/model/chatAnswerText';

it('omits empty trailing Luna references without removing real evidence or inline examples', () => {
  const answer = 'Проверялась только конфигурация образа.';
  expect(chatAnswerText(answer + ' Ссылка: `.`.')).toBe(answer);
  expect(chatAnswerText(answer + '\nВывод основан на находке сканера: `.`.')).toBe(answer);
  for (const suffix of [' Ссылка: `CVE-2025-1234`.', ' Ссылка: `.`. Это пример.', ' Знак `.`.']) {
    expect(chatAnswerText(answer + suffix)).toBe(answer + suffix);
  }
});
