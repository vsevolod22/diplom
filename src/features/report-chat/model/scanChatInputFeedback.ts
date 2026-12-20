import { validChatQuestion } from '@/shared/api/scans/llmChatContract';
import { utf8Bytes } from '@/shared/api/scans/vulnAdvisory';

export const SCAN_CHAT_INPUT_BYTE_LIMIT = 2048;
const plurals = new Intl.PluralRules('ru');
const segmenter = new Intl.Segmenter('ru');

export function formatChatCharacters(count: number) {
  const form = plurals.select(count);

  return `${count} ${form === 'one' ? 'символ' : form === 'few' ? 'символа' : 'символов'}`;
}

function overLimitFeedback(value: string, excess: number) {
  const segments = segmenter.segment(value);
  let remove = 0;
  for (let end = value.length; excess > 0 && end > 0; ) {
    const tail = segments.containing(end - 1)!;
    excess -= utf8Bytes(tail.segment);
    end = tail.index;
    remove++;
  }

  return `Текст слишком длинный. Уберите ${formatChatCharacters(remove)} с конца.`;
}

export function scanChatInputFeedback(value: string, visibleText = value): string | null {
  // The shared contract alone decides validity; these checks only explain a rejection.
  if (validChatQuestion(value)) {
    return null;
  }

  if (!value.trim()) {
    return 'Введите вопрос.';
  }

  const bytes = utf8Bytes(value);

  if (bytes > SCAN_CHAT_INPUT_BYTE_LIMIT) {
    return overLimitFeedback(visibleText, bytes - SCAN_CHAT_INPUT_BYTE_LIMIT);
  }

  if (/\b(?!https?:)[a-z][a-z0-9+.-]*:\/\/|javascript:|data:|file:/iu.test(value)) {
    return 'Используйте ссылки HTTP или HTTPS.';
  }

  if (/\b(?:https?:\/\/|www\.)[^/\s?#]*@/iu.test(value)) {
    return 'Уберите данные входа из ссылки.';
  }

  if (/[<>]/u.test(value)) {
    return 'Уберите угловые скобки и HTML.';
  }

  if (
    /\b(?:Bearer|password|api[_-]?key|token|secret)\s*[:=]|\b(?:sk-|sk-or-|AKIA)[A-Za-z0-9_-]+/iu.test(value)
  ) {
    return 'Уберите конструкции с паролями, токенами и ключами.';
  }

  if (/[A-Za-z0-9_+/=-]{40,}/u.test(value)) {
    return 'Уберите длинные непрерывные последовательности символов.';
  }

  if (/CANARY/iu.test(value)) {
    return 'Уберите служебный маркер CANARY.';
  }

  // eslint-disable-next-line no-control-regex
  if (/[\x00-\x08\x0b-\x1f\x7f-\x9f\u202a-\u202e\u2066-\u2069\ud800-\udfff]/u.test(value)) {
    return 'Уберите управляющие или повреждённые символы.';
  }

  return 'Уберите HTML, секреты и служебные символы.';
}
